/**
 * #4282 P1 — D1 catalogue: migrationRunner delegates to the catalogue.
 *
 * The catalogue is the D1 plane's single home for statement text; the
 * runner assembles each migration's sql from its catalogue codes and
 * remains the single D1 executor (delegation, not absorption).
 *
 * Anchors (measured from the base runner at 534e8903, before the
 * delegation — never re-derived from the delegated runner):
 *  - D1_MIGRATION_SQL_SHA256: sha256 of each migration's sql string.
 *    A change to any migration's text — a column, a DEFAULT, a seed
 *    value, even whitespace — fails this pin. Migrations are immutable;
 *    a new migration adds one hash line here.
 *  - D1_MIGRATION_STATEMENT_COUNTS: per-version statement counts.
 *  - D1_SEED_STATEMENTS: the 21 base seed-DML statements, exact
 *    text. Seeds do not change the schema model, so the equality
 *    pin cannot see them — this list is their anchor. #6115 adds
 *    26 more seed entries (the 0109 re-create copy-INSERTs);
 *    those are pinned by deriving them from the 0109 migration
 *    sql in the seed test below, not by hand-copying them here.
 *  - The expected-model fixture
 *    (tests/schema_component_d1_expected_model.json): the D1 schema
 *    model built by executing the base runner's migrations, in version
 *    order, through the P0 InMemorySchemaInstance — 151 tables, 153
 *    indexes (#6115: migration 0109 adds 6 tables + 40 indexes;
 *    144 → 150 tables, 111 → 151 indexes; #7146: migration 0110
 *    adds 1 table + 2 indexes; 150 → 151 tables, 151 → 153 indexes;
 *    #7221: migration 0111 adds 1 table + 2 indexes; 151 → 152
 *    tables, 153 → 155 indexes).
 *    The model keys indexes
 *    by name, so 0109's 36 preserved-index re-issues (same names as
 *    the pre-existing indexes they restore after the re-creates)
 *    add no new names to the model; real SQLite holds 191 indexes
 *    after 0111 (111 + 40 new + 36 preserved + 2 from #7146 + 2 from #7221). The fixture cannot
 *    see a missing preserved index — the FK pin test
 *    (tests/d1_fk_enforcement_6115.test.ts) is the proof: it runs
 *    real node:sqlite and its ON CONFLICT path requires
 *    job_run_records_identity_idx to exist after 0109.
 *    Regenerate only with SCHEMA_D1_FIXTURE_WRITE=1 from a
 *    clean checkout, and review the refreshed fixture in the PR diff:
 *    a refresh that changes an existing table without a migration is
 *    a defect, not a cleanup (same discipline as the grep baseline).
 *
 * Scope correction (measured on the tip, not the filing counts): the
 * runner carries 216 statements, not the filed ~148 + 5. The filing
 * counts counted only CREATE TABLE / CREATE INDEX / CREATE UNIQUE
 * INDEX lines; the runner also carries 50 ALTER TABLE statements, 1
 * DROP TABLE, and 10 seed-DML lines (the survey's 5 named seeds plus
 * 5 more in the v58 product-versions data migration, plus 10 more in
 * the v66 referral-codes migration that landed on main (534e8903) after
 * the P1 build base. All 216 are
 * catalogued here — a partial catalogue could not satisfy the
 * byte-identical acceptance pin. The `_migrations` bookkeeping table
 * (created by applyMigrations, not by a migration) is runner
 * infrastructure and is NOT catalogued.
 *
 * P6e decision (recorded here, per the P1 body): the inline seed
 * copies do NOT remain in the runner. Every seed line's text lives
 * only in its catalogue entry; the runner assembles it from the code.
 * Keeping copies would reintroduce the two-source drift this
 * programme exists to remove. P6e therefore has nothing left to
 * remove.
 */
import { describe, expect, it } from "vitest";
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { ALL_MIGRATIONS } from "../src/data/migrationRunner";
import {
  buildD1Catalogue,
  D1_CATALOGUE_ENTRIES,
  D1_MIGRATION_CODES,
  d1MigrationSql,
} from "../src/data/schemaComponent/d1Catalogue";
import { validateCatalogueEntry } from "../src/data/schemaComponent/catalogue";
import {
  InMemorySchemaInstance,
  runEqualityCheck,
  splitStatements,
  type SchemaModel,
} from "../src/data/schemaComponent/equalityHarness";

/** sha256 of each migration's sql string, measured from the base runner. */
const D1_MIGRATION_SQL_SHA256: Record<number, string> = {
  1: "ae376c28259a92df70e537e7740e1ddca1ee76ac9b979ddf4d70652c91c8ca8c",
  2: "994d90a739829055d5d039de3f9480d32c9a3779686a7efde2feee1332e98cfa",
  3: "eb7e10ced4d86fa10b0a8052b87aef76249ec880fc93cb6259ff48cdb061291e",
  4: "5cbfc445b9cb45927bb8a350f620d8b089cde396612df34e143081cba6f79274",
  5: "ac088ec90e08ac23cc41c0eedd2a8f91420b145ff2c4bfbc5f07f425a9086ecd",
  6: "740c0ef426b571e1f6fd73e71fe95aff5079626767167f9d89af8cc52b378719",
  7: "6923ff0b8d27de3b7836d7e26cd39b7cb0b40bd3e955c96ca7977a8b326b7b0a",
  8: "3dc3f3b8a607e351d697bb493f162dcb2fafb1c64b62e3adb690c937e74e5ef5",
  9: "d783d5d6aff34d5baffe8ce5262fe42e570ddcc703faec545c30fcd37578cc5e",
  10: "f5f69ef03f27b9d2c6f4fa8dd73895f19445c8be0687e3a9b5fbd5ae20dba274",
  11: "45a85bf1dc23565caad94dd9025326933b01d5c9b8cad705475a310d5d3e8817",
  12: "672caf1eaa5800db3e5bf91445b92cc390e7680a2e6ff82197014497b31b50f5",
  13: "3e59463fa840c6c359f956f9ad0464affcafd02452784580e0cc079033881410",
  14: "366d2df956ab110f202ee80b85d36403db9d0d71fbdf7b3548f08e3ecf274d9a",
  15: "287fcdbc558218179ad5dbe3dddf0f83dfe962c333be99e2991cc1a483c88bd5",
  16: "572fe3d3831d1394341b3b202280984bb954655e4d2b4fe7c3a2071392b85be9",
  17: "e1753259daaa511f049746eed52cfd4458623acdfd282d11167ca18b34ed7f61",
  18: "ea4a8b73c64eba7203cc34006fd5cb9abd4549909e8e9bc0ddd5c25182ec3871",
  19: "b94460a04da258a132decd9574e9f3ee8870279306c3badf21c1854fe4761ca1",
  20: "811e6adfb5ae4a9a144fc91a5f388b6517e12877ed86b4a61f34059a325fed44",
  21: "93236d290ad8762451eb73c971d1dfb5a36480cd85b15bcf147cd5577e86d024",
  22: "dbc3e57c67a151d8d95abe94d07e79d4a4680c288b235dfa05f27d014992fa3f",
  23: "65f708dac62bf737bbbcbf0c53efe727fd14cecd5e3898413dacca6c98f0873f",
  24: "460860c9f73421778ca13cc08b7137622a084043bdf0e0a739874d5082943876",
  25: "ddfda6a0ff3316c7d5d49b5dd8c422b9a938088fdeb58a952120253c8b4063c4",
  26: "ca23f34030fa697852a8b08f63c4988438c4fabf81dd4e0d23dda80dd12e336c",
  27: "64a87db7a7d511cf273abe7c53e77d8b076ee5d83f19f2858410600b6dbc2c91",
  28: "5df6caff08f2e3efa698f642d437f08b397bb8fd79b642cb63b04e0ad148077c",
  29: "983065019531853c1c3aeca0a260f75a63e8da79773771158ae5d272581512e9",
  30: "330d66035cf765eeee86b3d2e6e0258a9a30202ddbb96cdaeea629181ea6e4bd",
  31: "f98f0297c59ff30f5df2701a47daa5c674cce795100373b5ae750841656ea27b",
  32: "6962b249af992a5b8de91ea5dcced42d960a37cda448ff3996c0dedd66dd6843",
  33: "898dca3c36e21edc376d880ca7174e6b4e693fb60c3ecf9019c95f177839d732",
  34: "baacfe44e70d0f97093ae2128b52907fe4d459feaeb74e2a6fbdb5a20136a461",
  35: "cab5e376330728b1288048393adf5129063d32e91ec5203f5e6dc5340e4adb62",
  36: "6631d20d076bf0838b78520252f5124cbee52dffaac373094d7c1e43950a74e2",
  37: "d01c7c0d3e8986029e6d6f6b6afdda9f162128499dbe223d861dee5dbbe9bfdd",
  38: "e7bb35c4541426498b519b5bc2e669cdf7191d0267e457674d0953c66584a6fe",
  39: "061114261eb3ebf4cf5e9c3ecaaae25d8bdda372058daf2c9ba07f91ccbb2363",
  40: "9b42c8b8ec141d7a3e5962c1869149b201b8d50e2066495b88fd1c89797e3ed4",
  41: "30da753f26e70a7bb5ec6afb2b54674cae9cb31d3abe484aff88e7acb0b8f60f",
  42: "829c5c5c8cf56df58ebdce6db92ff0267971ec1f9697e08bdee8d9f71674c5f2",
  43: "f035b4d46a7564db018f0f7b3fafd63ab7779081d1be2ab121f9fbc72b30d22b",
  44: "66fbd25ab92facaf05828991c09b87b63d5cfcbc43c6f6c0194c26d8dbeb96bf",
  45: "2a01fcb6b2267b00d9dc18325dc68347108dcb7d5e2459b32cbca56caa26c7b7",
  46: "fee2e6af36cd772279ef5364030f2ec157b0542888fcff74c31fe8d37af2653e",
  47: "291667431032fce27f592e4c85dbecd1b38e5b4c53cc228488258651d1670239",
  48: "9f7471a567f303160fd3897ad7a88b5f0b275985de558171acefec1d4eebaa65",
  49: "7f21ef683cbe299acc4a11d4c8bbfd7b6c17ea74b1373feb1c76b6ae93240b19",
  50: "817a136395d978329c4e06bbdab27a761791594383416dff75179478907996dd",
  51: "55151bada94f5fdcd779cc73cc6654377f6d8611b7a0d90a268543cdb716304d",
  52: "1943156da346419067a10fff385873edcf897eaa660891e3a40edff22bf40c74",
  53: "acd98b0192c74ed3e3d43f0016f4cfa2cc36c0be7dc2cdd4b3cf9275c4be02f6",
  54: "b50bc0689780be4ad5e0896d0706dc0a550b46175d457329ab16a0335000aeec",
  55: "3db54166e6cfc67a2f8b3115310e1e7f8437ff391622be013d11cc1493d21970",
  56: "443b0eaf492fc13fdfaacf303218cd137fc2f6e6f5bf3bbd245a1096994a07b7",
  57: "af246269a138ece7bbae4aaed3297971b865ed6c39f4d4154c47c4c690136392",
  58: "60493ac87d07df6aa99d2cdad3a887782b59b8f1aa162cb1059b43191e324534",
  59: "be6f6edb7b787340c0c29f0d3a2b905af3b9b6e152dcde6b84c1e028d760b199",
  60: "e348f1d119a1b9ce360b20503c108f92803667a3d551dcecc63afef51f5e8124",
  61: "eff48788a99a65b357988427be9eb5d08753e9b20596456774d1d2a1fc8c51f4",
  62: "b21d1c020ccfd18fbad2476742bcff83d3fe8ea99039b78d953caea8de3217f3",
  63: "1ab5442d85c61ee93824d27f2b5b7cb58e5a5aba536cd559fe3582d7887d4a6c",
  64: "05351b7cc2e974a65e566e225a87d84a34318c1ac6c66311acb12d381c790121",
  65: "8ae8db73d068294023dddf8f77bba1f330a034a08ea31d70e53a8871e4a61fa3",
  66: "bc6889fe632afcd5f76a8998668a4d0a09aedb690aac5a876a367751d5b6b2d4",
  67: "651071233310241645a5a826fcca8c0b3de60c47eedbfa0ec5625428e54a3913",
  68: "7ea09289f5ad6227af9f658167ac90124a0d901b7537c68f3680904d1c605de3",
  69: "ddad4a10dbb801c08c67b5c4b3e587e689f7be39e3b51fc8287a126a7337c877",
  70: "df8d7fb4f485096b4f911e91d7b88d9ae820d31a75a9a48b164d9232dc74f22b",
  71: "c19368069237661aadf7af1f6a8eb015f12b705deed9f59af621482d896ea4bf",
  72: "9786cf1c24503046615b3bba4270cd79732e70d8127d8c17c03e7c190b0987f7",
  73: "6048450ab44e1b4f8e39ee9b428a42f23ff7f2a7385d350f52544fba8793a634",
  76: "e623ed7d7491e9edec5b3a06e4555d10b3a43829294fecf5ae5200c76021e7be",
  75: "e1e8450e299a7dab5e6f2a768e5db249020f2c22997dc40536da975518259836",
  74: "7b53a58d4917e8118af27ed53ff5611a9b6846b69499959de5c61b5fa9c51c18",
  77: "9ab9c8a81b2937bdc4ed9caf68f70951803baed677a1c35f4a29fa7da5c50096",
  78: "b21108871d584314ec5b14ddfdcb0381e80085583ffefa24364590f39c7defd5",
  79: "058ac5fa01d81432149e2c7a084b68cf4a42d2411baf141c624a899bb1ddc8d5",
  // #6072 adds migration 0080 (agent_screener_task_entries table).
  80: "6761e28c163ce021d52e5cee3dd57eb3989504d10ad585443386956657bd917e",
  // #6099 adds migration 0081 (job_run_records tenant_id +
  // projected_at_ms + unique identity index).
  81: "f5b6659bebc315b6f5ad499fa459c2f3b1f8b9196f28807fc2dcc614507ccd90",
  82: "6dbf344114cffc578c59fae8eb4b17abba4a459c6748fa603c0e6a9428ac37dd",
  // #6028/#6202 adds migration 0083 (the D1 stage-row mirror).
  83: "22376bf449c011f4a8a085ff2e0ab83da52e3c59fc03d8096fba047bc434e598",
  // #5102 adds migration 0084 (job_run_records binding tuple: 4
  // ALTERs + the binding-read index): 5 statements.
  84: "74b9fd18e06cb9b7abea9eceb2f53d69fb2fdc2d7f35ec42300fda893376b3a8",
  // #6151 S3 adds migration 0085 (saved nav presets: agent_nav_presets
  // + agent_nav_preset_state): 4 statements.
  85: "acbca0e1d709401ae86c4ca1b2388960761e8d311ea472987942959b9ad5f860",
  // #6006 adds migration 0086 (job_run_records outcome facts: 9
  // ALTERs). Renumbered 0083 -> 0086 on rebase (main took 0083-0085).
  86: "5ccea3ee0f4183d634f94f507f4914031e73c5e38a1cca6b60e2ef4e6f64ceb7",
  // #6151 S4 adds migration 0087 (nav admin config: allowances +
  // allow-lists + persona defaults): 4 statements. Renumbered
  // 0086 -> 0087 on rebase (main took 0086 for #6006).
  87: "881fa0f8c589e31f2a608b405481dba350778a6649596a6e7b5c1eb074b4e2d4",
  // #5160 adds migration 0088 (IDP attributes profile: rebuild
  // agent_user_profiles with the (internal_user_id, tenant_id) key
  // + the agent_identity_attribute_index table): 6 statements.
  // Renumbered 0086 -> 0087 on rebase (main took 0086 for #6006's
  // outcome facts), then 0087 -> 0088 on rebase (main took 0087
  // for #6151's nav admin config).
  88: "f037e33cafe2251ce50921754dedd1ee34ffff7d1404586bd135dfbf93351ff1",
  // #6102 adds migration 0089 (mas_events moves from the DO to D1
  // by replacement: the D1 table + its six indexes): 7 statements.
  89: "c71e3f5330d8bed684bfe29b8afb214320a4d57631874b2c000c9b311225b111",
  // Issue #6557 — the instance provenance carrier (one ALTER).
  90: "e01a768735f78765dca5c8175b0a4fa47445da5d44698fcdc51dcf0cc02fc9fc",
  // Issue #6557 — the four #3655 provenance columns on the run record.
  91: "512b256bba92bf3f267fb058cfa9245485b3c2bf4333ee2c36fb311a5a49f3f3",
  // #6503 adds migration 0092 (D1 unified_schedules table + 3
  // indexes + the built-in-goals seed): 5 statements. The five
  // system-schedule seeds are Recreate steps, not migration-applied
  // (#6503 step 7: a fresh store starts empty).
  92: "341f666879e5dfbdfca3165d521036fee8786c8066236926fad0a906ce4bdf00",
  // #6101 adds migration 0093 (run-record identity columns +
  // carrier-table drop): 6 statements.
  93: "883dd6c711bbb3dd9bd5cad36cb5d0a900a9308d88f1198c8df7a3400f2a7621",
  // #6604 adds migration 0094 (stock strategy catalog: strategies +
  // strategy_versions + strategy_usage tables + 3 indexes): 6 statements.
  94: "403a2dd3c4ce8f5d967ac95ad9ab707543f154162fd0ab2aab0ce353f0202dc6",
  // #6768 (Epic #6765) adds migration 0095 (agent_mcp_settings +
  // agent_mcp_jobs + 2 indexes): 4 statements.
  95: "1d2d3e25d3dfe481c19961f951b2b6161a37c01265404da0d18b7577d31bbcb2",
  // #6837 adds migration 0096 (Sessions family: 4 tables + 3 indexes): 7 statements.
  96: "0a51ededbcb1e2a249b905312959836f44f4eefb7e567aab4b1f7000039ad535",
  // #6699 adds migration 0097 (mas_delivery_claims +
  // user_request_quota_charges + user_request_quota_overrides +
  // 1 index): 4 statements.
  97: "e652dde16157fb86a63c953477d64fb429685a86f6587ac6fd5e3b480fdc1fdb",
  // #6874 adds migration 0098 (account bindings + broker registry
  // on D1: 2 tables): 2 statements.
  98: "f15a748f1acfa80edb74154ee49665a71ff52e5b7a8db97c4a62a0d9b5e22980",
  // #6926 adds migration 0099 (mas_opportunity_scans D1 mirror:
  // table + 1 index): 2 statements.
  99: "d56fe587f6c103a7b254481ed55168c44831d33cb8ce1da69ebc4b5b8495fe6a",
  // #6926 adds migration 0100 (mas_discovery_runs D1 mirror:
  // table + 1 index): 2 statements.
  100: "4dfdfd36d70fcb6935bacf158869350500b129a2a5a8840c9a0b31f502040c18",
  // #7036 adds migration 0101 (Memberships family: iaaa_memberships
  // + iaaa_genesis_markers + 2 indexes): 4 statements.
  101: "bd4e8ff31ea9ee543b019a4f18aad476ec599d450c9bab923c2a12262c210c7b",
  // #6734 adds migration 0102 (3 job_run_records provenance columns).
  102: "319934affda37eb8f06a5c88f42afc42ce5ebe5411c72b7a0f9dde141dda09a1",
  // #6799 adds migration 0103 (agent_feed_job_config table + 2
  // goal-retirement tombstones): 3 statements.
  103: "f6c6f8ca31340ca87af1319bb7467cfd7d15d798bc1e2cb2d4a99b26dfcacf93",
  // #7080 adds migration 0104 (Audit family: iaaa_audit_events
  // + 3 indexes): 4 statements.
  104: "09e65d4a7f56c7a02db8b90bd28620f38f767066db61c6364f48464cc25f3d2b",
  105: "7f04751b72aa12735d3b3eaea1f0f9773eddd7563f45d196eb531172b126cdee",
  106: "8aafb940bc5b56ea21c6635acab22f63b39db2bd1562fef98df4946b23e5c7d5",
  // #7167 adds migration 0107 (Synthesized source home: 1 table + 2 indexes).
  107: "5af08ad2bb3d74190ecb0b2dd5ac61b459bd124cba9399e68054ce7cb5eb06f7",
  // #7173 adds migration 0108 (Quotas family: iaaa_user_quotas table): 1 statement.
  108: "d89c057d560aa36588802351e58f350e02509f22d4d23828983a05c8ff2707f8",
  // #6115 adds migration 0109 (D1 referential spine: 6 new tables + 26 re-creates + 40 indexes + 36 preserved indexes).
  109: "25d573bf9d532a15e8d3bae3476f6ebec79255a4b282339b7918a11f9cb8f3cd",
  // #7146 adds migration 0110 (report-confirmation holds: 1 table + 2 indexes).
  110: "d32eda69d1ccb7526b0d78b594f6595720471b3a71f5d9e498af1ba30228bc6b",
  // #7221 adds migration 0111 (trade drafts home: 1 table + 2 indexes).
  111: "a2dd4b79cc40d1b97214766ef35c2b599672e76fe172e96aaeeffe923a75cc0a",
  // #7223 adds migration 0112 (autopilot state + policy verdicts: 2 tables + 1 index).
  112: "530eba4092305f0faaf74df6fd433cabe6ec3331a6eca3cf8bc5e4c5d826e2b5",
  // #7195 adds migration 0113 (DO-exit: iaaa_claims + iaaa_user_email_destinations + 1 index): 3 statements.
  113: "46da4b1030ba8bf168ca77b0bd55f777efc4771cc30276e430f0d5aebf223217",
  114: "8afd9ddaedd879484d1cc6a00bb476f33da668e7a1bd9e6098ac9fef8c706485",
  // #7298 adds migration 0115 (mas_reports D1 home): 1 statement.
  115: "6e4c8b1fbd15e8bf1803ff032311d1933d056478924a6215acb01033964dcf9c",
  // #6892 adds migration 0116 (research stores re-create under suffixed codes: 4 tables).
  116: "1e7b34e73a786282f044711cb8947f36b00796ee6f571f466640ef7e09e4820a",

};

/** Per-version statement counts, measured from the base runner. */
const D1_MIGRATION_STATEMENT_COUNTS: Record<number, number> = {
  1: 2,
  2: 4,
  3: 1,
  4: 5,
  5: 4,
  6: 5,
  7: 5,
  8: 5,
  9: 4,
  10: 1,
  11: 1,
  12: 4,
  13: 2,
  14: 4,
  15: 7,
  16: 5,
  17: 11,
  18: 2,
  19: 6,
  20: 2,
  21: 4,
  22: 5,
  23: 2,
  24: 2,
  25: 3,
  26: 2,
  27: 3,
  28: 2,
  29: 1,
  30: 1,
  31: 2,
  32: 1,
  33: 2,
  34: 2,
  35: 2,
  36: 3,
  37: 2,
  38: 1,
  39: 1,
  40: 3,
  41: 1,
  42: 1,
  43: 2,
  44: 1,
  45: 1,
  46: 4,
  47: 2,
  48: 2,
  49: 4,
  50: 2,
  51: 2,
  52: 2,
  53: 6,
  54: 3,
  55: 2,
  56: 2,
  57: 2,
  58: 31,
  // #6101 fix round removes the carrier-table CREATE from
  // migration 0059 (the table dies with the projector; the
  // DROP in 0093 stays): 4 → 3.
  59: 3,
  60: 3,
  61: 1,
  62: 3,
  63: 3,
  64: 2,
  65: 1,
  66: 10,
  67: 1,
  68: 1,
  69: 1,
  70: 1,
  71: 2,
  72: 2,
  73: 1,
  76: 1,
  75: 1,
  74: 2,
  77: 3,
  78: 1,
  79: 2,
  // #6072 adds migration 0080 (agent_screener_task_entries table): 1 statement.
  80: 1,
  // #6099 adds migration 0081 (job_run_records projection): 3 statements.
  81: 3,
  82: 9,
  83: 2,
  // #5102 adds migration 0084 (job_run_records binding tuple: 4
  // ALTERs + the binding-read index): 5 statements.
  84: 5,
  // #6151 S3 adds migration 0085 (saved nav presets: 2 tables + 2 indexes): 4 statements.
  85: 4,
  // #6006 adds migration 0086 (job_run_records outcome facts: 9 ALTERs).
  86: 9,
  // #6151 S4 adds migration 0087 (nav admin config: 3 tables + 1 index): 4 statements.
  87: 4,
  // #5160 adds migration 0088 (IDP attributes profile: rebuild
  // agent_user_profiles + the lookup-index table): 6 statements
  // (rename, create table, insert-from-legacy, drop legacy, unique
  // index, index table).
  88: 6,
  // #6102 adds migration 0089 (mas_events D1 table + six indexes):
  // 7 statements.
  89: 7,
  // Issue #6557 — one instance ALTER, four record ALTERs.
  90: 1,
  91: 4,
  // #6503 adds migration 0092 (D1 unified_schedules table + 3
  // indexes + the built-in-goals seed): 5 statements. The five
  // system-schedule seeds are Recreate steps, not migration-applied
  // (#6503 step 7: a fresh store starts empty).
  92: 5,
  // #6101 adds migration 0093 (run-record identity columns +
  // carrier-table drop): 6 statements.
  93: 6,
  // #6604 adds migration 0094 (stock strategy catalog: 3 tables +
  // 3 indexes): 6 statements.
  94: 6,
  // #6768 (Epic #6765) adds migration 0095 (agent_mcp_settings +
  // agent_mcp_jobs + 2 indexes): 4 statements.
  95: 4,
  // #6837 adds migration 0096 (Sessions family: 4 tables + 3 indexes): 7 statements.
  96: 7,
  // #6699 adds migration 0097 (mas_delivery_claims +
  // user_request_quota_charges + user_request_quota_overrides +
  // 1 index): 4 statements.
  97: 4,
  // #6874 adds migration 0098 (account bindings + broker registry):
  // 2 statements.
  98: 2,
  // #6926 adds migrations 0099/0100, each with a table and index.
  99: 2,
  100: 2,
  // #7036 adds migration 0101 (Memberships family: 2 tables +
  // 2 indexes): 4 statements.
  101: 4,
  // #6734 adds migration 0102 (3 ALTERs on job_run_records).
  102: 3,
  // #6799 adds migration 0103 (agent_feed_job_config table + 2
  // goal-retirement tombstones): 3 statements.
  103: 3,
  // #7080 adds migration 0104 (Audit family: 1 table +
  // 3 indexes): 4 statements.
  104: 4,
  // #7126 adds migration 0105 (Credentials family: 4 tables +
  // 5 indexes): 9 statements.
  105: 9,
  // #7143 adds migration 0106 (Proposals family: 5 tables +
  // 8 indexes): 13 statements.
  106: 13,
  // #7167 adds migration 0107 (Synthesized source home: 1 table +
  // 2 indexes): 3 statements.
  107: 3,
  // #7173 adds migration 0108 (Quotas family: 1 table): 1 statement.
  108: 1,
  // #6115 adds migration 0109 (D1 referential spine: 6 new tables +
  // 26 re-creates + 40 indexes + 36 preserved indexes): 186 statements.
  109: 186,
  // #7146 adds migration 0110 (report-confirmation holds: 1 table +
  // 2 indexes): 3 statements.
  110: 3,
  // #7221 adds migration 0111 (trade drafts home: 1 table + 2 indexes).
  111: 3,
  // #7223 adds migration 0112 (autopilot state + policy verdicts: 2 tables + 1 index).
  112: 3,
  // #7195 adds migration 0113 (DO-exit: 2 tables + 1 index): 3 statements.
  113: 3,
  114: 65,
  // #7298 adds migration 0115 (mas_reports D1 home): 1 statement.
  115: 1,
  // #6892 adds migration 0116 (research stores re-create: 4 tables).
  116: 4,

};

/** The 21 seed-DML statements, exact text, measured from the base runner. */
const D1_SEED_STATEMENTS: string[] = [
  "INSERT OR IGNORE INTO agent_referral_rules (id, earn_amount_usd, vesting_delay_ms, redemption_scope, updated_at_ms) VALUES ('default', 0.5, 604800000, 'pay-per-run', 0)",
  "INSERT OR IGNORE INTO agent_free_run_allowances (family, runs, updated_at_ms) VALUES\n  ('stock', 10, 0),\n  ('goal', 10, 0),\n  ('options', 10, 0),\n  ('strategy', 10, 0)",
  "UPDATE agent_subscription_plans SET approval_status = 'approved' WHERE approval_status = 'proposed'",
  "INSERT OR IGNORE INTO agent_approved_free_quotas (family, cap_runs, updated_at_ms, updated_by) VALUES\n  ('stock', 10, 0, NULL),\n  ('goal', 10, 0, NULL),\n  ('options', 10, 0, NULL),\n  ('strategy', 10, 0, NULL)",
  "INSERT OR IGNORE INTO agent_approved_free_quota_settings (id, window_kind, at_limit_action, updated_at_ms, updated_by) VALUES\n  ('default', 'month', 'upgrade_or_buy_credits', 0, NULL)",
  "INSERT OR IGNORE INTO agent_products (id, name, kind, description, created_at_ms, updated_at_ms)\n  VALUES\n    ('prod-per-run-stock', 'stock', 'per_run', NULL, 0, 0),\n    ('prod-per-run-goal', 'goal', 'per_run', NULL, 0, 0),\n    ('prod-per-run-options', 'options', 'per_run', NULL, 0, 0),\n    ('prod-per-run-strategy', 'strategy', 'per_run', NULL, 0, 0),\n    ('prod-free', 'Free', 'subscription', NULL, 0, 0)",
  "INSERT OR IGNORE INTO agent_products (id, name, kind, description, created_at_ms, updated_at_ms)\n  SELECT 'prod-sub-' || lower(replace(trim(name), ' ', '-')), MIN(name), 'subscription', NULL, MIN(created_at_ms), MIN(created_at_ms)\n  FROM agent_subscription_plans\n  GROUP BY 'prod-sub-' || lower(replace(trim(name), ' ', '-'))",
  "UPDATE agent_subscription_plans SET\n  product_id = 'prod-sub-' || lower(replace(trim(name), ' ', '-')),\n  segment = 'default',\n  version = (\n    SELECT COUNT(*) FROM agent_subscription_plans AS p2\n    WHERE 'prod-sub-' || lower(replace(trim(p2.name), ' ', '-')) = 'prod-sub-' || lower(replace(trim(agent_subscription_plans.name), ' ', '-'))\n      AND (p2.created_at_ms < agent_subscription_plans.created_at_ms OR (p2.created_at_ms = agent_subscription_plans.created_at_ms AND p2.id <= agent_subscription_plans.id))\n  ),\n  effective_from_ms = created_at_ms + (\n    SELECT COUNT(*) FROM agent_subscription_plans AS p2\n    WHERE 'prod-sub-' || lower(replace(trim(p2.name), ' ', '-')) = 'prod-sub-' || lower(replace(trim(agent_subscription_plans.name), ' ', '-'))\n      AND (p2.created_at_ms < agent_subscription_plans.created_at_ms OR (p2.created_at_ms = agent_subscription_plans.created_at_ms AND p2.id < agent_subscription_plans.id))\n  ),\n  effective_to_ms = NULL,\n  billing_period = CASE WHEN period_days = 365 THEN 'annual' ELSE 'monthly' END,\n  features_json = NULL,\n  stripe_price_id = NULL",
  "INSERT INTO agent_price_catalogue (id, family, price_usd, updated_at_ms, approval_status, approved_by, approved_at_ms, product_id, segment, version, effective_from_ms, effective_to_ms)\n  SELECT 'cat-' || family || '-default-v1', family, price_usd, updated_at_ms, approval_status, approved_by, approved_at_ms, 'prod-per-run-' || family, 'default', 1, updated_at_ms, NULL\n  FROM agent_price_catalogue_legacy",
  "UPDATE agent_products SET rank = 1 WHERE id = 'prod-free'",
  "INSERT OR IGNORE INTO agent_referral_code_rules (id, product_id, issuer, runs_per_code, reusable, expiry_days, attribution_mode, max_redemptions_per_code, max_redemptions_per_login, global_cap, redemption_count, active, created_at_ms, updated_at_ms)\n  VALUES\n    ('coderule-seed-prod-per-run-stock', 'prod-per-run-stock', 'platform_admin', 5, 0, 30, 'ledger', 1, 1, NULL, 0, 0, 0, 0),\n    ('coderule-seed-prod-per-run-goal', 'prod-per-run-goal', 'platform_admin', 5, 0, 30, 'ledger', 1, 1, NULL, 0, 0, 0, 0),\n    ('coderule-seed-prod-per-run-options', 'prod-per-run-options', 'platform_admin', 5, 0, 30, 'ledger', 1, 1, NULL, 0, 0, 0, 0),\n    ('coderule-seed-prod-per-run-strategy', 'prod-per-run-strategy', 'platform_admin', 5, 0, 30, 'ledger', 1, 1, NULL, 0, 0, 0, 0)",
  "INSERT OR IGNORE INTO job_pipeline_definition_versions (id, job_id, version, definition_json, updated_at) SELECT job_id || ':' || version, job_id, version, definition_json, updated_at FROM job_pipeline_definitions",
  // #5160 adds migration 0087 (IDP attributes profile: the legacy
  // backfill INSERT — the rebuild's INSERT ... SELECT).
  "INSERT INTO agent_user_profiles (user_login, display_name, phone, email, updated_at_ms, internal_user_id, tenant_id, idp_issuer, idp_attributes_json, provenance_json, idp_updated_at_ms)\n  SELECT user_login, display_name, phone, email, updated_at_ms, NULL, NULL, NULL, NULL, NULL, NULL\n  FROM agent_user_profiles_legacy",
  // #6503 adds migration 0092 (D1 unified_schedules seeds: five
  // system schedules + the nine built-in goals).
  `INSERT OR IGNORE INTO unified_schedules (id, kind, state, callback, operation, definition_json, owner_login, provenance_json, alarm_id, paused_at, created_at, updated_at) VALUES ('token-renewal', 'internal', 'paused', 'autoRenewETradeTokens', NULL, '{"type":"interval","intervalSeconds":2592000,"callback":"autoRenewETradeTokens"}', NULL, '{"origin":"system","createdBy":"system","reason":"token-renewal","createdAt":"2026-11-25T00:00:00.000Z"}', NULL, '2026-11-25T00:00:00.000Z', '2026-11-25T00:00:00.000Z', '2026-11-25T00:00:00.000Z')`,
  `INSERT OR IGNORE INTO unified_schedules (id, kind, state, callback, operation, definition_json, owner_login, provenance_json, alarm_id, paused_at, created_at, updated_at) VALUES ('retention', 'internal', 'paused', 'retention', NULL, '{"type":"interval","intervalSeconds":2592000,"callback":"retention"}', NULL, '{"origin":"system","createdBy":"system","reason":"retention","createdAt":"2026-11-25T00:00:00.000Z"}', NULL, '2026-11-25T00:00:00.000Z', '2026-11-25T00:00:00.000Z', '2026-11-25T00:00:00.000Z')`,
  `INSERT OR IGNORE INTO unified_schedules (id, kind, state, callback, operation, definition_json, owner_login, provenance_json, alarm_id, paused_at, created_at, updated_at) VALUES ('nightly-research', 'internal', 'active', 'runResearchSchedule', NULL, '{"type":"interval","intervalSeconds":86400,"callback":"runResearchSchedule"}', NULL, '{"origin":"system","createdBy":"system","reason":"nightly-research","createdAt":"2026-11-25T00:00:00.000Z"}', NULL, NULL, '2026-11-25T00:00:00.000Z', '2026-11-25T00:00:00.000Z')`,
  `INSERT OR IGNORE INTO unified_schedules (id, kind, state, callback, operation, definition_json, owner_login, provenance_json, alarm_id, paused_at, created_at, updated_at) VALUES ('sweep-stale-async-jobs', 'internal', 'paused', 'sweepStaleAsyncJobs', NULL, '{"type":"interval","intervalSeconds":2592000,"callback":"sweepStaleAsyncJobs"}', NULL, '{"origin":"system","createdBy":"system","reason":"sweep-stale-async-jobs","createdAt":"2026-11-25T00:00:00.000Z"}', NULL, '2026-11-25T00:00:00.000Z', '2026-11-25T00:00:00.000Z', '2026-11-25T00:00:00.000Z')`,
  `INSERT OR IGNORE INTO unified_schedules (id, kind, state, callback, operation, definition_json, owner_login, provenance_json, alarm_id, paused_at, created_at, updated_at) VALUES ('schedule-watchdog', 'internal', 'paused', 'watchdogMissedSchedules', NULL, '{"type":"interval","intervalSeconds":2592000,"callback":"watchdogMissedSchedules"}', NULL, '{"origin":"system","createdBy":"system","reason":"schedule-watchdog","createdAt":"2026-11-25T00:00:00.000Z"}', NULL, '2026-11-25T00:00:00.000Z', '2026-11-25T00:00:00.000Z', '2026-11-25T00:00:00.000Z')`,
  // #6799 adds migration 0103 (the two goal-retirement tombstones —
  // the 0092 seed statement above is NOT edited: the tombstones
  // cover fresh and deployed DBs alike).
  `UPDATE unified_schedules SET state = 'deleted', updated_at = '2026-12-01T00:00:00.000Z' WHERE id = 'index-refresh-wikipedia'`,
  `UPDATE unified_schedules SET state = 'deleted', updated_at = '2026-12-01T00:00:00.000Z' WHERE id = 'index-refresh-holdings'`,
  `INSERT OR IGNORE INTO unified_schedules (id, kind, state, callback, operation, definition_json, owner_login, provenance_json, alarm_id, paused_at, created_at, updated_at) VALUES ('daily-qa-sweep', 'goal', 'active', NULL, 'qa.run_sweep', '{"budgetCents":500,"cron":"0 6 * * *","enabled":true,"id":"daily-qa-sweep","name":"Daily QA sweep","operation":"qa.run_sweep"}', NULL, NULL, NULL, NULL, '2026-11-25T00:00:00.000Z', '2026-11-25T00:00:00.000Z'), ('opportunity-hunt', 'goal', 'active', NULL, 'search.opportunity_hunt', '{"budgetCents":1000,"cron":"0 7 * * *","enabled":true,"id":"opportunity-hunt","name":"Opportunity hunt","operation":"search.opportunity_hunt"}', NULL, NULL, NULL, NULL, '2026-11-25T00:00:00.000Z', '2026-11-25T00:00:00.000Z'), ('daily-social-post', 'goal', 'paused', NULL, 'social.publish', '{"budgetCents":1,"cron":"0 9 * * 1-5","enabled":false,"id":"daily-social-post","name":"Daily social post","operation":"social.publish","timeZone":"America/New_York"}', NULL, NULL, NULL, NULL, '2026-11-25T00:00:00.000Z', '2026-11-25T00:00:00.000Z'), ('resource-daily-rollup', 'goal', 'active', NULL, 'resource.rollup_daily', '{"budgetCents":1,"cron":"30 1 * * *","enabled":true,"id":"resource-daily-rollup","name":"SessionStore daily resource rollup","operation":"resource.rollup_daily","timeZone":"UTC"}', NULL, NULL, NULL, NULL, '2026-11-25T00:00:00.000Z', '2026-11-25T00:00:00.000Z'), ('resource-cap-alert', 'goal', 'active', NULL, 'resource.cap_alert', '{"budgetCents":1,"cron":"0 0 * * *","enabled":true,"id":"resource-cap-alert","name":"SessionStore 70% cap alert","operation":"resource.cap_alert","timeZone":"UTC"}', NULL, NULL, NULL, NULL, '2026-11-25T00:00:00.000Z', '2026-11-25T00:00:00.000Z'), ('resource-dashboard-comparison', 'goal', 'active', NULL, 'resource.dashboard_comparison', '{"budgetCents":1,"cron":"0 2 * * *","enabled":true,"id":"resource-dashboard-comparison","name":"SessionStore dashboard comparison","operation":"resource.dashboard_comparison","timeZone":"UTC"}', NULL, NULL, NULL, NULL, '2026-11-25T00:00:00.000Z', '2026-11-25T00:00:00.000Z'), ('autopilot-monthly-evaluation', 'goal', 'active', NULL, 'autopilot.evaluate', '{"budgetCents":1,"cron":"0 9 1 * *","enabled":true,"id":"autopilot-monthly-evaluation","name":"Autopilot monthly evaluation","operation":"autopilot.evaluate","timeZone":"UTC"}', NULL, NULL, NULL, NULL, '2026-11-25T00:00:00.000Z', '2026-11-25T00:00:00.000Z')`
];

const FIXTURE_PATH = path.join(
  path.dirname(fileURLToPath(import.meta.url)),
  "schema_component_d1_expected_model.json",
);

function expectedD1Model(): SchemaModel {
  if (process.env.SCHEMA_D1_FIXTURE_WRITE === "1") {
    const instance = new InMemorySchemaInstance();
    for (const migration of [...ALL_MIGRATIONS].sort(
      (a, b) => a.version - b.version,
    )) {
      instance.exec(migration.sql);
    }
    const model = instance.introspect() as SchemaModel;
    writeFileSync(FIXTURE_PATH, `${JSON.stringify(model, null, 2)}\n`);
    console.log(`d1 fixture written to ${FIXTURE_PATH}`);
    return model;
  }
  return JSON.parse(readFileSync(FIXTURE_PATH, "utf8")) as SchemaModel;
}

describe("D1 catalogue — migrationRunner delegates (#4282 P1)", () => {
  it("catalogues all 645 runner statements: 598 schema + 47 seed", () => {
    const catalogue = buildD1Catalogue();
    // #5086 adds migration 0070 (otel_config_overrides table): 224 → 225.
    // #4767 adds migrations 0071/0072 (4 D1 ALTERs): 225 → 229.
    // #4204 adds migration 0073 (D1 job_run_records recent-read index): 229 → 230.
    // #5865 adds migration 0074 (definition history: table + backfill): 230 → 232.
    // #3185 bridge adds migration 0077 (agent_usage_events mirror: table + 2 indexes): 234 → 237.
    // #5423 adds migration 0078 (agent_tenant_settings turn_step_timeout_ms column): 237 → 238.
    // #5425 adds migration 0079 (agent_tenant_settings SLO threshold columns): 238 → 240.
    // #6072 adds migration 0080 (agent_screener_task_entries table): 240 → 241.
    // #6099 adds migration 0081 (job_run_records tenant_id + projected_at_ms +
    // unique identity index): 241 → 244.
    // #6141 adds migration 0082 (referral trial-extension: 6 rule columns + ledger table + 2 indexes): 244 → 253.
    // #6028/#6202 adds migration 0083 (job_stage_events table + 1 index): 253 → 255.
    // #5102 adds migration 0084 (job_run_records binding tuple: 4 ALTERs + 1 index): 255 → 260.
    // #6151 S3 adds migration 0085 (saved nav presets: 2 tables + 2 indexes): 260 → 264.
    // #6006 adds migration 0086 (job_run_records outcome facts: 9 ALTERs): 264 → 273.
    // #6151 S4 adds migration 0087 (nav admin config: 3 tables + 1 index): 273 → 277.
    // #5160 adds migration 0088 (IDP attributes profile: rebuild + index table): 273 → 279.
    // #6102 adds migration 0089 (mas_events D1 table + six indexes): 283 → 290.
    // #6557 adds migrations 0090/0091 (instance provenance carrier + four
    // record provenance columns): 290 → 295.
    // #6503 adds migration 0092 (D1 unified_schedules table + 3 indexes + 6 seeds): 295 → 305.
    // #6101 adds migration 0093 (run-record identity columns + carrier-table drop): 305 → 311.
    // #6101 fix round removes the carrier-table CREATE (migration
    // 0059) — the table dies with the projector, so the catalogue
    // must not plan its creation (a create-then-drop pair
    // re-selects on every recreate run): 311 → 310.
    // #6604 adds migration 0094 (stock strategy catalog: 3 tables +
    // 3 indexes): 310 → 316.
    // Union: 316 (schema 297, seeds 19).
    // #6768 adds migration 0095 (agent_mcp_settings + agent_mcp_jobs + 2 indexes): 316 → 320.
    // #6837 adds migration 0096 (Sessions family: 4 tables + 3 indexes): 320 → 327.
    // #6699 adds migration 0097 (mas_delivery_claims +
    // user_request_quota_charges + user_request_quota_overrides +
    // 1 index): 327 → 331.
    // #6874 adds migration 0098 (2 account-binding tables): 331 → 333.
    // #6926 adds migrations 0099/0100 (2 tables + 2 indexes): 333 → 337.
    // #7036 adds migration 0101 (Memberships family: iaaa_memberships + iaaa_genesis_markers + 2 indexes): 337 → 341.
    // #6734 adds migration 0102 (3 job_run_records provenance columns): 341 → 344.
    // #6799 adds migration 0103 (agent_feed_job_config table + 2 goal-retirement tombstones): 344 → 347.
    // #7080 adds migration 0104 (Audit family: iaaa_audit_events + 3 indexes): 347 → 351.
    // #7126 adds migration 0105 (Credentials family: 4 tables + 5 indexes): 351 → 360.
    // #7143 adds migration 0106 (Proposals family: 5 tables + 8 indexes): 360 → 373.
    // #7167 adds migration 0107 (Synthesized source home: 1 table + 2 indexes): 373 → 376.
    // #7173 adds migration 0108 (Quotas family: 1 table): 376 → 377.
    // #6115 adds migration 0109 (D1 referential spine: 6 new tables + 26 re-creates + 40 indexes + 36 preserved indexes): 377 → 563.
    // #7146 adds migration 0110 (report-confirmation holds: 1 table + 2 indexes): 563 → 566.
    // #7221 adds migration 0111 (trade drafts home): 566 → 569.
    // #7223 adds migration 0112 (autopilot home): 569 → 572.
    // #7195 adds migration 0113 (DO-exit: 2 tables + 1 index): 572 → 575.
    // #6116 adds migration 0114 (65 D1 schema homes): 575 → 640.
    // #7298 adds migration 0115 (mas_reports D1 home): 640 → 641.
    // #6892 adds migration 0116 (research stores re-create: 4 tables): 641 → 645.
    expect(D1_CATALOGUE_ENTRIES.length).toBe(645);
    expect(catalogue.size()).toBe(645);
    expect(catalogue.byKind("schema").length).toBe(598);
    expect(catalogue.byKind("seed").length).toBe(47);

    const verbs = new Map<string, number>();
    const classify = (statement: string): string => {
      const upper = statement.trim().toUpperCase();
      for (const verb of [
        "CREATE UNIQUE INDEX",
        "CREATE TABLE",
        "CREATE INDEX",
        "ALTER TABLE",
        "DROP TABLE",
        "INSERT OR IGNORE",
        "INSERT INTO",
        "UPDATE",
      ]) {
        if (upper.startsWith(verb)) return verb;
      }
      return "OTHER";
    };
    for (const entry of D1_CATALOGUE_ENTRIES) {
      const validation = validateCatalogueEntry(entry);
      expect(validation.valid).toBe(true);
      const verb = classify(entry.statement);
      verbs.set(verb, (verbs.get(verb) ?? 0) + 1);
    }
    // #7167 adds migration 0107 (Synthesized source home: 1 table +
    // 2 indexes): CREATE TABLE 144 → 145, CREATE INDEX 98 → 100.
    // #7173 adds migration 0108 (Quotas family: 1 table):
    // CREATE TABLE 145 → 146, CREATE INDEX 100 → 100.
    // #6115 adds migration 0109 (D1 referential spine: 6 new tables +
    // 26 re-creates): CREATE TABLE 146 → 178, CREATE INDEX 100 → 168
    // (40 new FK indexes + 28 preserved), CREATE UNIQUE INDEX 11 → 19
    // (8 preserved).
    // #7146 adds migration 0110 (report-confirmation holds: 1 table +
    // 2 indexes): CREATE TABLE 178 → 179, CREATE INDEX 168 → 170.
    // #7221 adds migration 0111 (trade drafts home: 1 table +
    // 2 indexes): CREATE TABLE 179 → 180, CREATE INDEX 170 → 172.
    // #7223 adds migration 0112 (autopilot home: 2 tables +
    // 1 index): CREATE TABLE 180 → 182, CREATE INDEX 172 → 173.
    // #7195 adds migration 0113 (DO-exit: 2 tables + 1 index):
    // CREATE TABLE 182 → 184, CREATE INDEX 173 → 174.
    // #6116 adds migration 0114 (65 D1 schema homes) and #7298 adds
    // migration 0115 (mas_reports D1 home): CREATE TABLE 184 → 250.
    // #6892 adds migration 0116 (4 tables, re-create):
    // CREATE TABLE 250 → 254, CREATE INDEX 174 → 174.
    expect(verbs.get("CREATE TABLE")).toBe(254);
    expect(verbs.get("CREATE INDEX")).toBe(174);
    expect(verbs.get("CREATE UNIQUE INDEX")).toBe(19);
    // #6604 adds migration 0094 (stock strategy catalog: 3 tables +
    // 3 indexes): CREATE TABLE 115 → 118, CREATE INDEX 69 → 72.
    // #6837 adds migration 0096 (Sessions family: 4 tables +
    // 3 indexes): CREATE TABLE 120 → 124, CREATE INDEX 74 → 77.
    // #6699 adds migration 0097 (3 tables + 1 index):
    // CREATE TABLE 124 → 127, CREATE INDEX 77 → 78.
    // #6874 adds migration 0098 (2 tables): CREATE TABLE 127 → 129,
    // CREATE INDEX 78 → 78.
    // #6926 adds migrations 0099/0100 (2 tables + 2 indexes):
    // CREATE TABLE 129 → 131, CREATE INDEX 78 → 80.
    // #7036 adds migration 0101 (Memberships family: 2 tables +
    // 2 indexes): CREATE TABLE 131 → 133, CREATE INDEX 80 → 82.
    // #6799 adds migration 0103 (agent_feed_job_config table): CREATE TABLE 133 → 134, CREATE INDEX 82 → 82.
    // #7080 adds migration 0104 (Audit family: 1 table +
    // 3 indexes): CREATE TABLE 134 → 135, CREATE INDEX 82 → 85.
    // #7126 adds migration 0105 (Credentials family: 4 tables +
    // 5 indexes): CREATE TABLE 135 → 139, CREATE INDEX 85 → 90.
    // #7143 adds migration 0106 (Proposals family: 5 tables +
    // 8 indexes): CREATE TABLE 139 → 144, CREATE INDEX 90 → 98.
    // #6115 adds migration 0109 (D1 referential spine: 6 new tables
    // + 26 re-creates + 40 indexes + 36 preserved indexes): CREATE TABLE 146 → 178
    // (6 new + 26 re-creates), CREATE INDEX 100 → 168 (40 new FK indexes + 28
    // preserved), CREATE UNIQUE INDEX 11 → 19 (8 preserved), ALTER 96 →
    // 122 (26 renames), DROP 3 → 29 (26 legacy drops), INSERT INTO
    // 2 → 28 (26 copy-INSERTs).
    // #7146 adds migration 0110 (report-confirmation holds: 1 table +
    // 2 indexes): CREATE TABLE 178 → 179, CREATE INDEX 168 → 170.
    // #7221 adds migration 0111 (trade drafts home: 1 table +
    // 2 indexes): CREATE TABLE 179 → 180, CREATE INDEX 170 → 172.

    // #6101 adds migration 0093 (run-record identity columns: 5
    // ALTERs + the carrier-table drop): ALTER 88 → 93, DROP 2 → 3.
    expect(verbs.get("ALTER TABLE")).toBe(122);
    expect(verbs.get("DROP TABLE")).toBe(29);
    expect(verbs.get("INSERT OR IGNORE")).toBe(14);
    expect(verbs.get("INSERT INTO")).toBe(28);
    expect(verbs.get("UPDATE")).toBe(5);
  });

  it("every migration version has a code list matching the base count, with no orphan entries", () => {
    const versions = Object.keys(D1_MIGRATION_CODES)
      .map(Number)
      .sort((a, b) => a - b);
    // 0084 is F5's migration (job_run_records binding columns,
    // #5102), merged 2026-11-23 as f7b55d2 — the gap is filled and
    // versions run 1–87 contiguously (#6006's outcome facts were
    // renumbered 0083 -> 0086 on rebase: main took 0083-0085; #6151 S4
    // renumbered 0086 -> 0087: main took 0086 for #6006).
    // #5160's IDP profile renumbered 0086 -> 0087, then 0087 -> 0088
    // on rebase: main took 0086 for the outcome facts, then 0087
    // for the nav admin config).
    // #6102 adds migration 0089 (mas_events D1 table + six indexes).
    // #6557 adds migrations 0090/0091 (provenance).
    // #6503 adds migration 0092 (unified_schedules D1 table + goals
    // seed; renumbered 0089 -> 0092 on rebase: main took 0089-0091).
    // #6604 adds migration 0094 (stock strategy catalog: 3 tables +
    // 3 indexes).
    // #6768 adds migration 0095 (agent_mcp_settings + agent_mcp_jobs
    // + 2 indexes).
    // #6837 adds migration 0096 (Sessions family: 4 tables + 3 indexes).
    // #6699 adds migration 0097 (claims + quota D1 tables).
    // #6874 adds migration 0098 and #6926 migrations 0099/0100.
    // #7036 adds migration 0101 (Memberships family).
    // #6734 adds migration 0102 (hunt run record provenance).
    // #6799 adds migration 0103 (feed-job config + goal tombstones).
    // #7080 adds migration 0104 (Audit family).
    // #7126 adds migration 0105 (Credentials family).
    // #7143 adds migration 0106 (Proposals family).
    // #7167 adds migration 0107 (Synthesized source home).
    // #7173 adds migration 0108 (Quotas family).
    // #6115 adds migration 0109 (D1 referential spine).
    // #7146 adds migration 0110 (report-confirmation holds).
    // #7221 adds migration 0111 (trade drafts home).
    // #7223 adds migration 0112 (autopilot home).
    // #7195 adds migration 0113 (DO-exit).
    // #6116 adds migration 0114 (DO-to-D1 schema homes).
    // #7298 adds migration 0115 (mas_reports D1 home).
    // #6892 adds migration 0116 (research stores re-create).
    expect(versions).toEqual(
      Array.from({ length: 116 }, (_, i) => i + 1),
    );    const allCodes = new Set<string>();
    for (const version of versions) {
      const codes = D1_MIGRATION_CODES[version];
      expect(codes.length).toBe(D1_MIGRATION_STATEMENT_COUNTS[version]);
      for (const code of codes) {
        expect(allCodes.has(code)).toBe(false);
        allCodes.add(code);
      }
    }
    const entryCodes = new Set(D1_CATALOGUE_ENTRIES.map((e) => e.code));
    // Issue #6503 step 7 — the five system-schedule seeds are
    // Recreate steps, not migration-applied: a fresh store starts
    // empty and the onStart reconcile seeds them, so they are the
    // one deliberate exception to the no-orphan rule (the goals
    // seed IS migration-applied, as before).
    const recreateOnlyCodes = new Set([
      "seed.d1.unified_schedules.insert_token_renewal",
      "seed.d1.unified_schedules.insert_retention",
      "seed.d1.unified_schedules.insert_nightly_research",
      "seed.d1.unified_schedules.insert_sweep_stale_async_jobs",
      "seed.d1.unified_schedules.insert_schedule_watchdog",
    ]);
    for (const code of recreateOnlyCodes) {
      expect(entryCodes.has(code)).toBe(true);
      entryCodes.delete(code);
    }
    expect(allCodes).toEqual(entryCodes);
  });

  it("the 47 seed entries carry the exact seed statements (21 base + 26 copies)", () => {
    const catalogue = buildD1Catalogue();
    const seedStatements = catalogue
      .byKind("seed")
      .map((entry) => entry.statement)
      .sort();
    // The 26 #6115 copy-INSERTs are the INSERT INTO ... _legacy
    // statements of migration 0109, derived from the migration sql
    // itself — never hand-copied, so the pin cannot drift from the
    // migration it guards.
    const migration0109 = ALL_MIGRATIONS.find((m) => m.version === 109);
    expect(migration0109).toBeDefined();
    const copies = splitStatements(migration0109!.sql).filter(
      (s) => s.trim().toUpperCase().startsWith("INSERT INTO") && s.includes("_legacy"),
    );
    expect(copies).toHaveLength(26);
    expect(seedStatements).toEqual([...D1_SEED_STATEMENTS, ...copies].sort());
    for (const entry of catalogue.byKind("seed")) {
      expect(entry.code.startsWith("seed.d1.")).toBe(true);
      expect(entry.form).toBe("literal");
    }
  });

  it("each migration's sql is assembled from its catalogue codes, in order", () => {
    const catalogue = buildD1Catalogue();
    for (const migration of ALL_MIGRATIONS) {
      const codes = D1_MIGRATION_CODES[migration.version];
      const expected = codes.map((code) => catalogue.get(code).statement);
      expect(splitStatements(migration.sql)).toEqual(expected);
      expect(d1MigrationSql(migration.version)).toBe(migration.sql);
    }
  });

  it("each migration's sql is byte-identical to the base (sha256 pin)", () => {
    for (const migration of ALL_MIGRATIONS) {
      const digest = createHash("sha256")
        .update(migration.sql, "utf8")
        .digest("hex");
      expect(digest).toBe(D1_MIGRATION_SQL_SHA256[migration.version]);
    }
  });

  it("equality pin: the catalogue builds the base D1 schema exactly (D1 plane)", async () => {
    const catalogue = buildD1Catalogue();
    const expected = expectedD1Model();
    const { diff, report } = await runEqualityCheck(catalogue, expected);
    expect(report).toBe(
      "schema diff: no differences — the catalogue-built schema equals the expected schema",
    );
    expect(diff.missingTables).toEqual([]);
    expect(diff.extraTables).toEqual([]);
    expect(diff.missingIndexes).toEqual([]);
    expect(diff.extraIndexes).toEqual([]);
    expect(diff.missingColumns).toEqual([]);
    expect(diff.extraColumns).toEqual([]);
    expect(diff.changedColumns).toEqual([]);
    expect(diff.changedIndexes).toEqual([]);
    expect(diff.missingConstraints).toEqual([]);
    expect(diff.extraConstraints).toEqual([]);
  });
});
