const { test, after } = require("node:test");
const assert = require("node:assert/strict");
const env = require("./setupTestEnvironment.cjs");
const { mockAsyncStorage: storage, failNextWrite } = require("./mockAsyncStorage.cjs");
env.installTestEnvironment();
after(() => env.restoreTestEnvironment());

const { loadSession, logout } = require("../../src/services/auth.service.ts");
const { updateInspection, loadInspections, getVisibleInspectionById } = require("../../src/services/inspection.service.ts");
const { loadReportSnapshot } = require("../../src/services/report.service.ts");
const { inspectorPresentation: present } = require("../../src/utils/inspectionInspector.ts");
const { buildReportHTML } = require("../../src/templates/reportTemplate.ts");
const {
  REPORT_ADMIN: admin, REPORT_INSPECTOR: inspector, REPORT_WORKER: worker,
  REPORT_SUPERVISOR: supervisor, seedReportStorage,
} = require("./reportFixtures.cjs");

async function session(account) {
  await storage.setItem("segea_user_session", JSON.stringify({ userId: account.id }));
  const user = await loadSession();
  assert.equal(user.id, account.id);
  return user;
}

async function prepare(account) {
  const { currentInspections: [pending, compliant] } = await seedReportStorage();
  const rows = JSON.parse(await storage.getItem("inspections"));
  const row = rows.find(i => i.id === pending.id);
  Object.assign(row, {
    checklist: compliant.checklist, resultadoAutomatico: "Aprobada", inspector: "Dato anterior",
  });
  await storage.setItem("inspections", JSON.stringify(rows));
  const user = await session(account);
  await loadInspections();
  return { user, row };
}

const decision = (row, estado = "Rechazada") => ({
  ...row, estado, motivoRechazo: "Prueba", inspectorRol: "supervisor",
  inspectorId: worker.id, inspectorNombre: "Nombre inyectado", inspector: "Otro nombre",
});

for (const account of [admin, inspector]) {
  for (const estado of ["Aprobada", "Rechazada"]) {
    test(account.rol + " · " + estado + " conserva la identidad de sesión al recargar y exportar", async () => {
      const { user, row } = await prepare(account);
      const name = user.nombre + " " + user.apellido;
      const role = account === admin ? "Administrador" : "Inspector";
      await updateInspection(decision(row, estado));
      user.nombre = "Modificado";
      await session(account === admin ? inspector : admin);
      await loadInspections();
      const saved = getVisibleInspectionById(row.id);
      assert.equal(saved.inspectorRol, account.rol);
      assert.equal(saved.inspectorId, account.id);
      assert.equal(saved.inspectorNombre, name);
      assert.equal(saved.inspector, "Dato anterior");
      assert.equal(saved.estado, estado);
      assert.equal(saved.trabajadorId, row.trabajadorId);
      assert.equal(saved.resultadoAutomatico, row.resultadoAutomatico);
      assert.ok(present(saved).display.includes(name + " · " + role));
      const report = await loadReportSnapshot();
      const entry = report.inspections.find(i => i.id === row.id);
      const html = buildReportHTML([], [], [entry], [], "inspections");
      assert.ok(html.includes(name + " · " + role));
      assert.doesNotMatch(html, /inyectado|Modificado|Dato anterior/);
      await assert.rejects(updateInspection(decision(row)), /ya fue revisada/);
    });
  }
}

for (const account of [worker, supervisor]) {
  test(account.rol + " no puede firmar ni suplantar a otro usuario", async () => {
    const { row } = await prepare(account);
    const before = await storage.getItem("inspections");
    await assert.rejects(updateInspection(decision(row)), /permisos/);
    assert.equal(await storage.getItem("inspections"), before);
  });
}

for (const next of [admin, inspector, null]) {
  test("Interrupción durante lectura · " + (next?.rol ?? "cierre de sesión"), async t => {
    const { row } = await prepare(inspector);
    const before = await storage.getItem("inspections");
    const read = storage.getItem.bind(storage);
    t.mock.method(storage, "getItem", async key => {
      const value = await read(key);
      if (key === "inspections") {
        await logout();
        if (next) await session(next);
      }
      return value;
    });
    await assert.rejects(updateInspection(decision(row)), /sesión cambió/);
    assert.equal(await read("inspections"), before);
  });
}

test("El cambio durante una escritura ya iniciada no reasigna la decisión", async t => {
  const { row } = await prepare(inspector);
  const write = storage.setItem.bind(storage);
  t.mock.method(storage, "setItem", async (key, value) => {
    if (key === "inspections") await session(admin);
    return write(key, value);
  });
  await updateInspection(decision(row));
  await loadInspections();
  const saved = getVisibleInspectionById(row.id);
  assert.equal(saved.inspectorId, inspector.id);
  assert.equal(saved.inspectorRol, "inspector");
});

test("Una escritura fallida no atribuye la revisión al primer intento", async () => {
  const { row } = await prepare(inspector);
  failNextWrite("inspections");
  await assert.rejects(updateInspection(decision(row)), /almacenamiento/);
  assert.equal(getVisibleInspectionById(row.id).estado, "Pendiente");
  await session(admin);
  await updateInspection(decision(row));
  assert.equal(getVisibleInspectionById(row.id).inspectorId, admin.id);
});

test("Sin rol anterior no se consulta la sesión ni se reconstruye un cargo", async () => {
  const { currentInspections: [, old] } = await seedReportStorage();
  await session(admin);
  const original = Object.freeze({ ...old, inspectorNombre: "Original <&>" });
  assert.equal(present(original).summary, original.inspectorNombre);
  assert.equal(present(original).role, undefined);
  const html = buildReportHTML([], [], [{ ...original, inspectorRol: "inspector" }], [], "inspections");
  assert.match(html, /Original &lt;&amp;&gt; · Inspector/);
  assert.doesNotMatch(html, /Original <&>/);
});

test("Una identidad incompleta, histórica o contradictoria no acredita el rol", async () => {
  const { currentInspections: [, old] } = await seedReportStorage();
  for (const fields of [{ inspectorId: "" }, { inspectorNombre: null }, { fechaRevision: "inválida" },
    { origen: "legacy" }, { inspectorRol: "supervisor" }, { estadoRevision: "Pendiente" }]) {
    const result = present({ ...old, inspectorRol: "administrador", ...fields });
    assert.equal(result.role, undefined);
    assert.doesNotMatch(result.display, /Responsable de revisión:/);
  }
});
