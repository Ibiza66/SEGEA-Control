const { test } = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { compileFunction } = require("node:vm");
const ts = require("typescript");
require("./setupTestEnvironment.cjs").installTestEnvironment();

function loadComponent(component, push) {
  const fileName = require.resolve("../../src/components/common/home/" + component + ".tsx");
  const { outputText } = ts.transpileModule(readFileSync(fileName, "utf8"), {
    fileName, compilerOptions: { jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.CommonJS },
  });
  const mocks = {
    "react-native": { View: "View", Text: "Text", Image: "Image", Pressable: "Pressable",
      StyleSheet: { create: styles => styles } },
    "expo-router": { router: { push } },
    "expo-haptics": { selectionAsync: async () => {} },
    "@expo/vector-icons": { Ionicons: "Icon", MaterialCommunityIcons: "Icon" },
    "@/src/theme/theme": require("../../src/theme/theme.ts"),
    "@/assets/logo/logo-segea.png": "logo",
  };
  const result = {};
  compileFunction(outputText, ["require", "exports"])(name => mocks[name] ?? require(name), result);
  return result.default;
}

const header = loadComponent("HomeHeader");
const props = { greeting: "Buenas tardes", position: "Supervisor", today: "martes, 29 de diciembre de 2026" };

test("Inicio conserva el logo, separa saludo y nombre personal y respeta la fecha recibida", () => {
  const [logo, greeting, name, meta] = header({ ...props, name: " Ana María " }).props.children;
  assert.equal(logo.props.source, "logo");
  assert.equal(greeting.props.children[0].props.children, props.greeting);
  assert.equal(name.props.children, "Ana María");
  const [role, date] = meta.props.children;
  assert.equal(role.props.children, props.position);
  assert.equal(role.props.style.backgroundColor, "#C6E1F3");
  assert.equal(role.props.style.color, "#005A9C");
  assert.equal(date.props.children, props.today);
  assert.equal(date.props.style.textTransform, undefined);
  assert.equal(meta.props.style.flexWrap, "wrap");
});

test("Cada saludo mantiene su icono decorativo de 20 unidades", () => {
  for (const [greeting, icon] of [["Buenos días", "weather-sunset-up"],
    ["Buenas tardes", "weather-sunny"], ["Buenas noches", "weather-night"]]) {
    const row = header({ ...props, greeting }).props.children[1];
    const symbol = row.props.children[1];
    assert.equal(symbol.props.name, icon);
    assert.equal(symbol.props.size, 20);
    assert.equal(symbol.props.accessible, false);
  }
});

test("Inicio omite nombres vacíos o repetidos y nunca atribuye un rol sin sesión", () => {
  for (const name of [undefined, "  ", "Supervisor", " supervisor "]) {
    assert.equal(header({ ...props, name }).props.children[2], null);
  }
  assert.equal(header({ ...props, position: "" }).props.children[3].props.children[0], null);
});

for (const [role, title, route] of [
  ["administrador", "Consultar inspecciones", "/inspections"],
  ["supervisor", "Consultar inspecciones", "/inspections"],
  ["inspector", "Revisar inspecciones", "/inspections"],
  ["trabajador", "Realizar check-in", "/check-in"],
]) test("Inicio conserva la acción de " + role, async () => {
  const paths = [];
  const render = loadComponent("PrimaryActionCard", path => paths.push(path));
  const card = render({ role });
  const [icon, content, arrow] = card.props.children;
  assert.equal(card.props.accessibilityLabel, title);
  assert.equal(content.props.children[0].props.children, title);
  const compact = title === "Consultar inspecciones";
  assert.equal(content.props.children[1].props.children === "Estado e historial", compact);
  assert.equal(icon.props.children.props.size, compact ? 26 : 34);
  assert.equal(arrow.props.name, "chevron-forward");
  await card.props.onPress();
  assert.deepEqual(paths, [route]);
});
