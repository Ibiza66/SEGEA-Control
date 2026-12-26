const { test } = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { compileFunction } = require("node:vm");
const ts = require("typescript");

// Inspección de las propiedades del TSX real. La medición de los bordes es nativa.
const flatten = style => Array.isArray(style)
  ? Object.assign({}, ...style.flat(Infinity))
  : style;

function layout(component, os, bottom = 0, dependencies = {}) {
  const fileName = require.resolve("../../src/components/layout/" + component + ".tsx");
  const { outputText } = ts.transpileModule(readFileSync(fileName, "utf8"), {
    fileName,
    compilerOptions: {
      jsx: ts.JsxEmit.ReactJSX,
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
    },
  });
  const mocks = {
    "react-native": {
      Platform: { OS: os },
      StyleSheet: { create: styles => styles, flatten },
      ScrollView: "ScrollView", View: "View", Pressable: "Pressable", Text: "Text",
    },
    "react-native-safe-area-context": {
      SafeAreaView: "SafeAreaView",
      useSafeAreaInsets: () => ({ top: 48, bottom }),
    },
    "expo-router": { usePathname: () => "/tasks" },
    "@expo/vector-icons": { Ionicons: "Ionicons" },
    ...dependencies,
  };
  const exports = {};
  compileFunction(outputText, ["require", "exports"], { filename: fileName })(
    name => mocks[name] ?? require(name), exports
  );
  return exports.default;
}

test("Android protege solo el borde superior fuera del desplazamiento", () => {
  const render = layout("ScreenScrollView", "android");
  const outer = render({
    style: [{ flex: 1 }, { backgroundColor: "#F5F7FA" }],
    children: "Contenido", keyboardShouldPersistTaps: "handled",
  });
  assert.equal(outer.type, "SafeAreaView");
  assert.deepEqual(outer.props.edges, ["top"]);
  assert.equal(outer.props.style.backgroundColor, "#F5F7FA");
  const scroll = outer.props.children;
  assert.equal(scroll.type, "ScrollView");
  assert.equal(scroll.props.keyboardShouldPersistTaps, "handled");
  assert.equal(scroll.props.children, "Contenido");
});

test("El espacio visual sustituye al margen anterior sin acumularlo", () => {
  const render = layout("ScreenScrollView", "android");
  const content = Object.freeze({ paddingTop: 68, paddingBottom: 120, paddingHorizontal: 24 });
  const outer = render({
    contentContainerStyle: [content],
    androidContentStyle: { paddingTop: 20, paddingBottom: 24 },
  });
  assert.deepEqual(flatten(outer.props.children.props.contentContainerStyle),
    { paddingTop: 20, paddingBottom: 24, paddingHorizontal: 24 });
});

test("ScreenContainer no reserva dos veces la barra inferior en Android", () => {
  const scroll = layout("ScreenScrollView", "android");
  const render = layout("ScreenContainer", "android", 48, {
    "@/src/components/layout/ScreenScrollView": { default: scroll },
    "./GradientBackground": { default: "Gradient" },
    "../../theme/theme": { Theme: { spacing: { lg: 24, xxl: 48, md: 16 }, layout: { bottomBarHeight: 80 } } },
  });
  const child = render({ children: "Guardar" }).props.children;
  assert.equal(child.type, scroll);
  const inner = scroll(child.props).props.children;
  assert.equal(flatten(inner.props.contentContainerStyle).paddingBottom, 16);
  assert.equal(inner.props.children, "Guardar");
});

test("La navegación inferior conserva su mínimo y responde al margen del sistema", () => {
  for (const bottom of [0, 16, 48]) {
    const bar = layout("BottomNavigation", "android", bottom)();
    assert.equal(flatten(bar.props.style).paddingBottom, Math.max(25, bottom));
    assert.equal(bar.props.children.length, 4);
    assert.equal(bar.props.children[2].props.accessibilityState.selected, true);
  }
});

test("En iOS y web se conserva el contenido original sin el borde adicional", () => {
  for (const os of ["ios", "web"]) {
    const view = layout("ScreenScrollView", os)({
      contentContainerStyle: { paddingTop: 48 }, androidContentStyle: { paddingTop: 16 },
    });
    assert.equal(view.type, "ScrollView");
    assert.equal(view.props.contentContainerStyle.paddingTop, 48);
    assert.equal(view.props.androidContentStyle, undefined);
  }
});
