/**
 * #7884 one job — settings-change notification contract (types
 * only). The DO-stub webhook sender is deleted: delivery is the
 * direct in-process SupraSet subscriber
 * (createDirectSettingsChangeNotifier, @supra/set). No namespace,
 * no stub, no secret, no timeout remains in SupraPub.
 */
export type SettingsChangeKind = "broker_selection_changed" | "mode_changed";

export interface SettingsChange {
  kind: SettingsChangeKind;
  login: string;
  changedAt: string;
}

export type SettingsChangeNotifier = (change: SettingsChange) => void;
