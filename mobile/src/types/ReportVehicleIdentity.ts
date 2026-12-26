/** Una sola fuente ya autorizada. El identificador permite contrastar la referencia original. */
type Identity = Readonly<{
  source: "inspection_snapshot" | "current_vehicle";
  vehicleId: string;
  patente?: string;
  marca?: string;
  modelo?: string;
} & ({ patente: string } | { marca: string } | { modelo: string })>;

/** vehicleId exterior procede exclusivamente de la inspección visible. */
export type ReportVehicleIdentity =
  | Readonly<{ status: "resolved"; vehicleId: string; identity: Identity }>
  | Readonly<{
      status: "unavailable" | "historical_incomplete" | "inconsistent" | "restricted";
      vehicleId: string;
      identity?: never;
    }>
  | Readonly<{ status: "unidentified"; vehicleId?: never; identity?: never }>;
