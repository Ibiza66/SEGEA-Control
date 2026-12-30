// Solo las dos fichas de ejemplo originales y la cuenta de prueba de trabajador.
export function trialVehicle(v: { id: string; patente?: string; marca?: string; modelo?: string }, owner?: string) {
  return __DEV__ && owner === "2" && (
    (v.id === "1" && v.patente === "AA-BB-11" && v.marca === "Toyota" && v.modelo === "Hilux") ||
    (v.id === "2" && v.patente === "CC-DD-22" && v.marca === "Ford" && v.modelo === "Ranger")
  );
}
