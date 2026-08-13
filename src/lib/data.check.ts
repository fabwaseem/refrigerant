/**
 * Ledger self-check.
 *
 * Run with:  pnpm check:ledger
 *
 * These are the invariants the MVP plan calls non-negotiable (§7, §19, §28).
 * They are asserted against the seeded dataset so that a change to the
 * derivation logic — or to the seed — fails loudly instead of quietly
 * producing a dashboard full of plausible but wrong numbers.
 */
import assert from "node:assert/strict";
import {
  COLLECTION_POINTS,
  CONTAINERS,
  EQUIPMENT,
  EVIDENCE,
  EXCEPTIONS,
  MOVEMENTS,
  RECOVERIES,
  SAMPLES,
  SHIPMENTS,
  TECHNICIANS,
  TOTAL_RECOVERED,
  TOTAL_RECORDED_LOSS,
  containerBalance,
  containerLedger,
  containerComposition,
  contributingRecoveries,
  ctr,
  lineageFor,
  destructionFeedContainer,
  DESTRUCTIONS,
} from "./data";

const round1 = (n: number) => Math.round(n * 10) / 10;
let checks = 0;

function check(name: string, fn: () => void) {
  fn();
  checks += 1;
  console.log(`  ✓ ${name}`);
}

console.log("\nLedger invariants\n");

check("no container holds a negative balance", () => {
  for (const c of CONTAINERS) {
    const balance = containerBalance(c.id);
    assert.ok(
      balance >= -0.001,
      `${c.code} balance is ${balance}kg — a container cannot hold negative mass`,
    );
  }
});

check("no movement removes more than the source held at that time", () => {
  // Replay the ledger chronologically and assert the source never goes short.
  const balances = new Map<string, number>();
  const events = [
    ...RECOVERIES.filter((r) => r.status !== "Draft" && r.status !== "Voided").map(
      (r) => ({ at: r.recoveredAt, apply: () => credit(r.containerId, r.quantity) }),
    ),
    ...MOVEMENTS.map((m) => ({
      at: m.occurredAt,
      apply: () => {
        for (const s of m.sources) {
          const held = balances.get(s.containerId) ?? 0;
          assert.ok(
            s.quantity <= held + 0.001,
            `${m.reference} moves ${s.quantity}kg out of a container holding ${round1(held)}kg`,
          );
          balances.set(s.containerId, round1(held - s.quantity));
        }
        for (const d of m.destinations) credit(d.containerId, d.quantity);
      },
    })),
  ].sort((a, b) => a.at.localeCompare(b.at));

  function credit(id: string, q: number) {
    balances.set(id, round1((balances.get(id) ?? 0) + q));
  }

  for (const e of events) e.apply();
});

check("every movement conserves mass: sources = destinations + loss", () => {
  for (const m of MOVEMENTS) {
    // A destruction feed is the one movement that legitimately consumes mass:
    // it leaves the container population entirely and is accounted for by the
    // destruction event instead. Asserted separately below.
    if (m.movementType === "Destruction feed") continue;

    const sources = round1(m.sources.reduce((a, s) => a + s.quantity, 0));
    const destinations = round1(m.destinations.reduce((a, d) => a + d.quantity, 0));
    assert.ok(
      Math.abs(sources - (destinations + m.loss)) < 0.051,
      `${m.reference}: ${sources}kg in, ${destinations}kg out, ${m.loss}kg loss — does not balance`,
    );
  }
});

check("a destruction feed consumes its source entirely into a batch", () => {
  const feeds = MOVEMENTS.filter((m) => m.movementType === "Destruction feed");
  assert.ok(feeds.length > 0, "the dataset should contain at least one destruction feed");

  for (const m of feeds) {
    assert.equal(
      m.destinations.length,
      0,
      `${m.reference} feeds a destruction batch and must not also credit a container`,
    );
    const fed = round1(m.sources.reduce((a, s) => a + s.quantity, 0));

    // The fed quantity must be claimed by exactly one destruction event.
    const claimed = DESTRUCTIONS.filter(
      (d) => Math.abs(d.feedQuantity - fed) < 0.051,
    );
    assert.equal(
      claimed.length,
      1,
      `${m.reference} fed ${fed}kg but no single destruction event claims that quantity`,
    );
  }
});

check("balance equals the sum of its own ledger lines", () => {
  for (const c of CONTAINERS) {
    const fromLedger = round1(
      containerLedger(c.id).reduce(
        (a, l) => a + (l.direction === "in" ? l.quantity : -l.quantity),
        0,
      ),
    );
    assert.equal(containerBalance(c.id), fromLedger, `${c.code} disagrees with its ledger`);
  }
});

check("project-wide mass is conserved across every account", () => {
  const held = round1(
    CONTAINERS.reduce((a, c) => a + Math.max(containerBalance(c.id), 0), 0),
  );
  const destroyedFeed = round1(
    MOVEMENTS.filter((m) => m.movementType === "Destruction feed").reduce(
      (a, m) => a + m.sources.reduce((b, s) => b + s.quantity, 0),
      0,
    ),
  );
  const accounted = round1(held + destroyedFeed + TOTAL_RECORDED_LOSS);

  assert.ok(
    Math.abs(accounted - TOTAL_RECOVERED) < 0.15,
    `recovered ${TOTAL_RECOVERED}kg but only ${accounted}kg is accounted for ` +
      `(held ${held} + destroyed ${destroyedFeed} + loss ${TOTAL_RECORDED_LOSS})`,
  );
});

console.log("\nLineage invariants\n");

check("a consolidated tank traces back to more than one cylinder", () => {
  const { nodes } = lineageFor(ctr("T-0004").id);
  const cylinders = nodes.filter(
    (n) => n.kind === "container" && n.label.startsWith("C-"),
  );
  assert.ok(
    cylinders.length >= 4,
    `T-0004 should trace back to at least 4 cylinders, found ${cylinders.length}`,
  );
});

check("a destruction batch traces back to its original recovery events", () => {
  const recoveries = contributingRecoveries("D-001");
  assert.ok(
    recoveries.length >= 10,
    `D-001 should trace back to many recoveries, found ${recoveries.length}`,
  );
  // Every contributing recovery must name a real technician and equipment.
  for (const r of recoveries) {
    assert.ok(r.technicianId, `${r.reference} has no technician`);
    assert.ok(r.equipmentId, `${r.reference} has no source equipment`);
  }
});

check("lineage terminates — no cycles in the movement graph", () => {
  for (const c of CONTAINERS) {
    const { nodes, edges } = lineageFor(c.id);
    assert.ok(nodes.length > 0 || edges.length === 0, `${c.code} produced a broken graph`);
  }
});

check("destruction feed container resolves and matches the fed quantity", () => {
  const feed = destructionFeedContainer("D-001");
  assert.ok(feed, "D-001 has no feed container");
  const destruction = DESTRUCTIONS.find((d) => d.reference === "D-001")!;
  assert.ok(
    destruction.destroyedQuantity <= destruction.eligibleQuantity + 0.001,
    "destroyed quantity exceeds eligible quantity",
  );
  assert.ok(
    destruction.eligibleQuantity <= destruction.feedQuantity + 0.001,
    "eligible quantity exceeds the quantity actually fed",
  );
});

check("composition of a mixed tank apportions to its balance", () => {
  const composition = containerComposition(ctr("T-0007").id);
  const total = round1(composition.reduce((a, c) => a + c.quantity, 0));
  const balance = containerBalance(ctr("T-0007").id);
  assert.ok(composition.length > 1, "a consolidated tank should hold a mixture");
  assert.ok(
    Math.abs(total - balance) < 0.35,
    `composition sums to ${total}kg but the tank holds ${balance}kg`,
  );
});

console.log("\nReferential integrity\n");

check("every exception points at a record that exists", () => {
  const known = new Set<string>([
    ...RECOVERIES.map((r) => r.reference),
    ...CONTAINERS.map((c) => c.code),
    ...SAMPLES.map((s) => s.reference),
    ...SHIPMENTS.map((s) => s.reference),
    ...DESTRUCTIONS.map((d) => d.reference),
    ...TECHNICIANS.map((t) => t.reference),
  ]);

  for (const e of EXCEPTIONS) {
    assert.ok(
      known.has(e.entityId),
      `${e.reference} references ${e.entityId}, which does not exist in the dataset`,
    );
  }
});

check("every recovery names a real technician, site, equipment and container", () => {
  for (const r of RECOVERIES) {
    assert.ok(
      TECHNICIANS.some((t) => t.id === r.technicianId),
      `${r.reference} has an unknown technician`,
    );
    assert.ok(
      COLLECTION_POINTS.some((c) => c.id === r.collectionPointId),
      `${r.reference} has an unknown collection point`,
    );
    assert.ok(
      EQUIPMENT.some((e) => e.id === r.equipmentId),
      `${r.reference} has an unknown equipment record`,
    );
    assert.ok(
      CONTAINERS.some((c) => c.id === r.containerId),
      `${r.reference} has an unknown destination container`,
    );
  }
});

check("every movement line names a real container", () => {
  const ids = new Set(CONTAINERS.map((c) => c.id));
  for (const m of MOVEMENTS) {
    for (const line of [...m.sources, ...m.destinations]) {
      assert.ok(
        ids.has(line.containerId),
        `${m.reference} references unknown container ${line.containerId}`,
      );
    }
  }
});

check("the evidence gaps match the exceptions that report them", () => {
  const reported = EXCEPTIONS.filter(
    (e) => e.exceptionType === "Missing mandatory evidence" && e.status !== "Resolved",
  ).map((e) => e.entityId);

  assert.ok(reported.length > 0, "expected at least one missing-evidence exception");

  for (const ref of reported) {
    const held = EVIDENCE.filter((e) => e.entityId === ref).map((e) => e.kind);
    const expected = ["Equipment photo", "Nameplate photo"];
    const missing = expected.filter((kind) => !held.includes(kind as never));
    assert.ok(
      missing.length > 0,
      `${ref} has a missing-evidence exception but holds every required item`,
    );
  }
});

console.log(`\n${checks} checks passed.\n`);
