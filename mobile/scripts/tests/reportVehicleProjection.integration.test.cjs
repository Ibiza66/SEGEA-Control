"use strict";
const { test, beforeEach, afterEach, mock } = require("node:test");
const assert = require("node:assert/strict");
const environment = require("./setupTestEnvironment.cjs");
const { mockAsyncStorage: storage, failNextRead, getStorageSnapshot } = require("./mockAsyncStorage.cjs");
environment.installTestEnvironment();
const fixtures = require("./reportFixtures.cjs");
const auth = require("../../src/services/auth.service.ts");
const inventory = require("../../src/services/vehicle.service.ts");
const { loadReportSnapshot: load } = require("../../src/services/report.service.ts");
const { formatReportVehicleIdentity: format } = require("../../src/utils/reportVehicleIdentity.ts");
environment.restoreTestEnvironment();

const { REPORT_WORKER: worker, REPORT_OTHER_WORKER: other, REPORT_ADMIN: admin,
  REPORT_INSPECTOR: inspector, REPORT_SUPERVISOR: supervisor } = fixtures;
const save = (key, value) => storage.setItem(key, JSON.stringify(value));
async function session(user) {
  await save("segea_user_session", { userId: user.id });
  assert.equal((await auth.loadSession()).id, user.id);
}
function vehicle(id, marca) {
  return { ...fixtures.createReportVehicle(), id, marca, modelo: "Modelo", patente: "AA-BB-11",
    nfc: "NFC-SECRETO", documentos: "DOC-SECRETO", costo: "COSTO-SECRETO" };
}
let own, foreign, shared, legacy, fleet;
beforeEach(async () => {
  const data = await fixtures.seedReportStorage();
  own = { ...data.currentInspections[0], id: "a", vehicleId: "009" };
  foreign = { ...data.currentInspections[2], id: "b", vehicleId: "9" };
  shared = { ...foreign, id: "c", vehicleId: "009" };
  legacy = { ...data.legacyInspections[0], vehicleId: "old" };
  fleet = [vehicle("009", "Propia"), vehicle("9", "Ajena"), vehicle("old", "HIST-SECRETO"),
    vehicle("unused", "SIN-VINCULO")];
  await save("vehicles", fleet);
  await save("inspections", [own, foreign, shared, legacy]);
  await session(worker);
});
afterEach(() => mock.restoreAll());

function limited(snapshot, ids) {
  assert.deepEqual(Object.keys(snapshot.vehicleIdentities), ids);
  assert.deepEqual(snapshot.inspections.map(i => i.id), ids);
  for (const key of ["vehicles", "members", "tasks"]) assert.deepEqual(snapshot[key], []);
  assert.doesNotMatch(JSON.stringify(snapshot), /SECRETO|SIN-VINCULO/);
}

test("Trabajador, solo ficha asociada y campos mínimos, sin getters generales", async () => {
  for (const key of ["getVehicles", "getVehicleById", "loadVehicles"]) {
    mock.method(inventory, key, () => assert.fail(key));
  }
  const snapshot = await load("9");
  limited(snapshot, ["a"]);
  assert.doesNotMatch(JSON.stringify(snapshot), /Ajena/);
  assert.deepEqual(snapshot.vehicleIdentities.a, {
    status: "resolved", vehicleId: "009",
    identity: { source: "current_vehicle", vehicleId: "009", patente: "AA-BB-11",
      marca: "Propia", modelo: "Modelo" },
  });
  assert.equal(format(snapshot.vehicleIdentities.a), "AA-BB-11 · Propia Modelo — Ficha actual · Ref. 009");
});

test("Segundo trabajador simulado, vehículo compartido sin inspección ajena", async () => {
  // El catálogo local solo incluye una cuenta de trabajador.
  mock.method(auth, "getCurrentUser", () => ({ ...other }));
  const snapshot = await load();
  limited(snapshot, ["b", "c"]);
  assert.equal(snapshot.vehicleIdentities.b.identity.marca, "Ajena");
  assert.equal(snapshot.vehicleIdentities.c.identity.marca, "Propia");
  assert.ok(!JSON.stringify(snapshot).includes(own.observaciones));
});

test("Sin inspecciones propias no consulta vehículos ni revela existencia", async () => {
  await save("inspections", [foreign, legacy]);
  const spy = mock.method(storage, "getItem");
  limited(await load(), []);
  assert.ok(!spy.mock.calls.some(call => call.arguments[0] === "vehicles"));
});

test("Supervisor solo actuales y una lectura contextual", async () => {
  await session(supervisor);
  const spy = mock.method(storage, "getItem");
  const report = await load();
  limited(report, ["a", "b", "c"]);
  assert.equal(spy.mock.calls.filter(c => c.arguments[0] === "vehicles").length, 1);
  assert.equal(report.vehicleIdentities.b.identity.marca, "Ajena");
});

for (const user of [inspector, admin]) {
  test(`${user.rol} conserva histórico sin reconstruir y respeta alcance`, async () => {
    await session(user);
    const report = await load();
    if (user === admin) {
      assert.deepEqual(report.vehicles.map(v => v.id), fleet.map(v => v.id));
      assert.ok(report.tasks.length && report.members.length);
    } else limited(report, ["a", "b", "c", legacy.id]);
    assert.equal(report.vehicleIdentities.a.identity.marca, "Propia");
    assert.deepEqual(report.vehicleIdentities[legacy.id], { status: "historical_incomplete", vehicleId: "old" });
    assert.doesNotMatch(JSON.stringify(report.vehicleIdentities), /SECRETO|SIN-VINCULO/);
  });
}

test("Histórico y actual del mismo vehículo mantienen procedencias independientes", async () => {
  await session(inspector);
  await save("inspections", [own, { ...legacy, vehicleId: own.vehicleId }]);
  const rows = (await load()).vehicleIdentities;
  assert.equal(rows.a.status, "resolved");
  assert.equal(rows[legacy.id].status, "historical_incomplete");
});

for (const [name, vehicles, status] of [
  ["Inexistente sin aproximar patente ni ceros", [vehicle("9", "Otro")], "unavailable"],
  ["Duplicado triple", Array(3).fill(vehicle("009", "Duplicada")), "inconsistent"],
  ["Campo no textual", [{ id: "009", patente: {}, marca: "Marca" }], "inconsistent"],
  ["Sin descripción", [{ id: "009", patente: "  " }], "inconsistent"],
]) {
  test(name, async () => {
    await save("vehicles", vehicles);
    assert.deepEqual((await load()).vehicleIdentities.a, { status, vehicleId: "009" });
  });
}

test("Identidad parcial sin completar con otra ficha", async () => {
  await save("vehicles", [{ id: "009", marca: " Solo " }, fleet[1]]);
  assert.equal(format((await load()).vehicleIdentities.a), "Solo — Ficha actual · Ref. 009");
});
test("Referencias inválidas y ausentes", async () => {
  for (const vehicleId of [undefined, null, 9, " ", " 009", {}]) {
    await save("inspections", [{ ...own, vehicleId }]);
    assert.deepEqual((await load()).vehicleIdentities.a, { status: "unidentified" });
  }
});
test("Inspecciones duplicadas no sobrescriben identidades", async () => {
  await save("inspections", [own, own]);
  await assert.rejects(load, /duplicada/);
});

const specialIds = ["__proto__", "proto", "constructor", "prototype", "toString", "hasOwnProperty"];

test("Claves especiales autorizadas coexisten como propiedades propias sin cambiar el prototipo", async () => {
  const records = specialIds.map((id, index) => ({ ...own, id, vehicleId: `V-${index}` }));
  await save("vehicles", [...fleet, ...records.map(row => vehicle(row.vehicleId, row.id))]);
  await save("inspections", [own, ...records, foreign]);
  const snapshot = await load();
  limited(snapshot, ["a", ...specialIds]);
  const rows = snapshot.vehicleIdentities;
  assert.equal(Object.getPrototypeOf(rows), null);
  assert.ok(Object.isFrozen(rows));
  assert.equal(rows.a.identity.marca, "Propia");
  for (const { id, vehicleId } of records) {
    assert.ok(Object.hasOwn(rows, id));
    assert.equal(rows[id].identity.vehicleId, vehicleId);
    assert.equal(rows[id].identity.marca, id);
  }
  assert.doesNotMatch(JSON.stringify(snapshot), /Ajena/);
});

test("Las claves especiales ajenas no se heredan ni revelan vehículos de otro trabajador", async () => {
  await save("inspections", [own, ...specialIds.map(id => ({ ...foreign, id }))]);
  const snapshot = await load();
  limited(snapshot, ["a"]);
  const rows = snapshot.vehicleIdentities;
  for (const id of specialIds) {
    assert.equal(id in rows, false);
    assert.equal(rows[id], undefined);
  }
  assert.doesNotMatch(JSON.stringify(snapshot), /Ajena/);
});

test("Cada clave especial duplicada con otra referencia vehicular invalida el reporte", async () => {
  for (const id of specialIds) {
    await save("inspections", [{ ...own, id }, own, { ...own, id, vehicleId: "9" }]);
    await assert.rejects(load, /duplicada/, id);
  }
});

test("Sin sesión", async () => {
  await auth.logout();
  await assert.rejects(load, /permisos/);
});

for (const [name, interrupt] of [
  ["Cierre", () => auth.logout()],
  ["Cambio de usuario", () => session(admin)],
  ["Reautenticación de la misma cuenta", () => session(worker)],
  ["Cambio de rol con el mismo ID", () => {
    mock.method(auth, "getCurrentUser", () => ({ ...worker, rol: "supervisor" }));
  }],
]) {
  test(`${name} durante la lectura vehicular`, async () => {
    const read = storage.getItem.bind(storage);
    mock.method(storage, "getItem", async key => {
      const data = await read(key);
      if (key === "vehicles") await interrupt();
      return data;
    });
    await assert.rejects(load, /permisos|sesión cambió/);
  });
}
test("Fallo de lectura y recuperación sin reutilizar datos previos", async () => {
  await load();
  failNextRead("vehicles", "Interrupción");
  await assert.rejects(load, /Interrupción/);
  await save("vehicles", []);
  assert.equal((await load()).vehicleIdentities.a.status, "unavailable");
});
test("JSON dañado no filtra valores del inventario en el error", async () => {
  await storage.setItem("vehicles", "INVENTARIO-SECRETO");
  await assert.rejects(load, { message: "El almacenamiento de vehículos no es válido." });
});
test("Una consulta anterior no entrega datos al cambiar de sesión durante otra carga", async () => {
  await session(supervisor);
  const read = storage.getItem.bind(storage);
  let next;
  mock.method(storage, "getItem", async key => {
    if (key === "vehicles" && !next) {
      await session(worker);
      next = load();
    }
    return read(key);
  });
  await assert.rejects(load, /sesión cambió/);
  const snapshot = await next;
  limited(snapshot, ["a"]);
  assert.doesNotMatch(JSON.stringify(snapshot), /Ajena/);
});
test("Consultas concurrentes independientes, proyecciones congeladas y originales intactos", async () => {
  const before = getStorageSnapshot();
  const [first, second] = await Promise.all([load(), load()]);
  const rows = first.vehicleIdentities;
  assert.notEqual(rows.a.identity, second.vehicleIdentities.a.identity);
  for (const value of [rows, rows.a, rows.a.identity]) assert.ok(Object.isFrozen(value));
  assert.throws(() => { rows.a.identity.marca = "Cambio"; }, TypeError);
  first.inspections[0].vehicleId = "9";
  assert.equal(rows.a.vehicleId, "009");
  assert.deepEqual(rows, second.vehicleIdentities);
  assert.deepEqual(getStorageSnapshot(), before);
});
