const { test } = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { compileFunction } = require("node:vm");
const ts = require("typescript");
require("./setupTestEnvironment.cjs").installTestEnvironment();
const { getMaintenanceInfo } = require("../../src/services/preventiveMaintenance.service.ts");

const fileName = require.resolve("../../src/components/cards/VehicleCard.tsx");
const { outputText } = ts.transpileModule(readFileSync(fileName, "utf8"), {
  fileName, compilerOptions: { jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.CommonJS },
});
const mocks = {
  "react-native": {
    View: "View", Text: "Text", Image: "Image", Pressable: "Pressable",
    StyleSheet: { create: styles => styles },
  },
  "@expo/vector-icons": { Ionicons: "Icon" },
  "@/src/theme/theme": require("../../src/theme/theme.ts"),
  "../vehicles/TechnicalInspectionStatus": { default: "TechnicalStatus" },
};
const component = {};
compileFunction(outputText, ["require", "exports"])(name => mocks[name] ?? require(name), component);
const render = component.default;
const vehicle = { patente: "TEST", marca: "Marca", modelo: "Modelo", anio: 2024, estado: "Activo" };

function nodes(element) {
  if (Array.isArray(element)) return element.flatMap(nodes);
  if (!element?.props) return [element];
  return [element, ...nodes(element.props.children)];
}

test("Listado conserva foto, estado, acceso al detalle y ausencia de aviso sin plan autorizado", () => {
  let opened = false;
  const foto = "file:///foto-local.jpg";
  const card = render({ ...vehicle, variant: "fleet", foto, onPress: () => { opened = true; } });
  const content = nodes(card);
  assert.deepEqual(content.find(node => node?.type === "Image").props.source, { uri: foto });
  assert.ok(content.includes("Activo"));
  assert.ok(content.includes("Km sin registrar"));
  assert.ok(!content.includes("Preventiva · "));
  assert.equal(card.props.accessibilityRole, "button");
  card.props.onPress();
  assert.ok(opened);
});

for (const [km, color] of [[99000, "#E0F3E8"], [99400, "#FFF1CD"], [100000, "#FDE4E4"],
  [100500, "#FDE4E4"], [100501, "#FDE4E4"], [undefined, "#E9EDF2"]]) {
  test("Listado conserva el mensaje preventivo para " + (km ?? "lectura ausente"), () => {
    const plan = Object.freeze(getMaintenanceInfo({ kilometraje: km, kilometrajeProximaMantencion: 100000 }));
    const card = render({ ...vehicle, variant: "fleet", kilometraje: km, plan });
    const content = nodes(card);
    assert.ok(content.includes(plan.mensaje));
    assert.ok(content.includes("Preventiva · "));
    assert.ok(content.some(node => node?.props?.name === "car-sport-outline"));
    assert.equal(card.props.children.at(-1).props.style[1].backgroundColor, color);
  });
}

test("Check-in conserva la revisión documental y su tarjeta original", () => {
  const content = nodes(render({ ...vehicle, checkInVehicleId: "001" }));
  assert.equal(content.find(node => node?.type === "TechnicalStatus").props.vehicleId, "001");
  assert.ok(!content.some(node => node?.props?.name === "chevron-forward"));
});
