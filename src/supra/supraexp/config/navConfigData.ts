/**
 * Navigation registry leaf entrypoint (#7838 residency cycle fix).
 *
 * navConfigData is pure configuration data; consumers that read it at
 * module-init time (client navConfig/routes/deepLinks, server persona
 * door) import it through this leaf (@supra/exp/config), never through
 * the capability barrel. The barrel also exports resident surfaces
 * whose client seams chain back into navConfig; in the bundled worker
 * that cycle evaluated navConfig before the barrel body assigned
 * navConfigData (TypeError: reading 'sections' of undefined, Fast
 * gates startup budget). One definition: config/nav-config.json,
 * re-exported by the barrel for existing consumers.
 */
import rawNavConfig from "./nav-config.json";
import { navConfigSchema } from "./navConfigSchema";

export const navConfigData = navConfigSchema.parse(rawNavConfig);
