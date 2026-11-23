import React, { useEffect, useState } from "react";
import { Modal, Text, View } from "react-native";
import { request } from "../api";
import {
  Button,
  Card,
  Page,
  Field,
  Form,
  ErrorText,
  Busy,
  s,
  useTask,
  confirm,
} from "../ui";
export default function Planning() {
  const [plans, setPlans] = useState<any[]>([]),
    [lists, setLists] = useState<any[]>([]),
    [name, setName] = useState(""),
    [selected, setSelected] = useState<string | null>(null);
  const task = useTask();
  async function load() {
    await task.run(async () => {
      const [p, l] = await Promise.all([
        request("/api/kitchen/plans"),
        request("/api/kitchen/lists"),
      ]);
      setPlans(p.plans);
      setLists(l.lists);
    });
  }
  useEffect(() => {
    load();
  }, []);
  return (
    <Page
      title="Plan & shop"
      description="From a good idea to a stocked pantry."
      onRefresh={load}
      refreshing={task.busy}
    >
      <ErrorText error={task.error} />
      <Busy busy={task.busy} />
      <Text style={s.h2}>Your meal plan</Text>
      {!plans.length ? (
        <Text style={s.subtitle}>
          Open a recipe and choose “Plan this meal” to begin.
        </Text>
      ) : null}
      {plans.map((p) => (
        <Card key={p.id}>
          <Text style={s.h2}>{p.recipe.name}</Text>
          <Text style={s.text}>
            {p.date} · {p.slot} · {p.servings} servings
          </Text>
          <Button
            title="Remove meal"
            secondary
            disabled={task.busy}
            onPress={() =>
              confirm(
                "Remove planned meal?",
                "Your saved recipe is kept.",
                () =>
                  task.run(async () => {
                    await request("/api/kitchen/plans/" + p.id, "DELETE", {});
                    setPlans(plans.filter((x) => x.id !== p.id));
                  }),
              )
            }
          />
        </Card>
      ))}
      <Text style={s.h2}>Shopping lists</Text>
      <Field
        label="New list name"
        value={name}
        onChangeText={setName}
        maxLength={100}
      />
      <Button
        title="Create shopping list"
        disabled={!name.trim() || task.busy}
        onPress={() =>
          task.run(async () => {
            const l = await request("/api/kitchen/lists", "POST", { name });
            setLists([l, ...lists]);
            setName("");
          })
        }
      />
      {lists.map((l) => (
        <Card key={l.id}>
          <Text style={s.h2}>{l.name}</Text>
          <Button
            title="Open list"
            secondary
            onPress={() => setSelected(l.id)}
          />
          {plans.length ? (
            <Button
              title="Add needs from all planned meals"
              secondary
              disabled={task.busy}
              onPress={() =>
                task.run(async () => {
                  await request(
                    "/api/kitchen/lists/" + l.id + "/from-plans",
                    "POST",
                    { plan_ids: plans.map((p) => p.id) },
                  );
                  setSelected(l.id);
                })
              }
            />
          ) : null}
        </Card>
      ))}
      <Modal
        visible={!!selected}
        animationType="slide"
        onRequestClose={() => setSelected(null)}
      >
        {selected ? (
          <ShoppingList id={selected} onClose={() => setSelected(null)} />
        ) : null}
      </Modal>
    </Page>
  );
}
function ShoppingList({ id, onClose }: { id: string; onClose: () => void }) {
  const [data, setData] = useState<any>({ lines: [] }),
    [query, setQuery] = useState(""),
    [found, setFound] = useState<any[]>([]),
    [basket, setBasket] = useState<any>(null),
    [add, setAdd] = useState<any>(null);
  const task = useTask();
  async function refresh() {
    setData(await request("/api/kitchen/lists/" + id));
  }
  useEffect(() => {
    task.run(refresh);
  }, [id]);
  const lines: any[] = data.lines;
  const pending = lines.filter((l) => l.state === "basket");
  return (
    <Page
      title={data.list?.name || "Shopping list"}
      description="Only confirmed purchases change your inventory."
      onRefresh={() => task.run(refresh)}
      refreshing={task.busy}
    >
      <Button title="Close list" secondary onPress={onClose} />
      <ErrorText error={task.error} />
      <Busy busy={task.busy} />
      <Field
        label="Find a product to add"
        value={query}
        onChangeText={setQuery}
      />
      <Button
        title="Search products"
        secondary
        disabled={task.busy || query.length < 3}
        onPress={() =>
          task.run(async () =>
            setFound(
              (
                await request(
                  "/api/kitchen/ingredients?q=" +
                    encodeURIComponent(query) +
                    "&public=1",
                )
              ).ingredients,
            ),
          )
        }
      />
      {found.slice(0, 10).map((p: any, i: number) => (
        <Card key={p.ref || i}>
          <Text style={s.text}>
            {p.name} · {p.brand || p.source}
          </Text>
          <Button
            title="Choose product"
            secondary
            onPress={() => {
              setAdd(p);
              setFound([]);
            }}
          />
        </Card>
      ))}
      {add ? (
        <Card>
          <Text style={s.h2}>Add {add.name}</Text>
          <Form
            initial={{ quantity: 1, unit: "each" }}
            fields={[
              { key: "quantity", label: "Amount", numeric: true },
              { key: "unit", label: "Unit" },
            ]}
            onSave={async (d) => {
              await request("/api/kitchen/lists/" + id + "/lines", "POST", {
                ref: add.ref,
                ...d,
                quantity: Number(d.quantity),
              });
              setAdd(null);
              setQuery("");
              await refresh();
            }}
          />
          <Button
            title="Cancel product"
            secondary
            onPress={() => setAdd(null)}
          />
        </Card>
      ) : null}
      {lines.map((l) => (
        <Card key={l.id}>
          <Text style={s.h2}>{l.product.name}</Text>
          <Text style={s.text}>
            {l.quantity} {l.unit} ·{" "}
            {l.state === "basket"
              ? "In basket"
              : l.state === "purchased"
                ? "Purchased"
                : "Needed"}
          </Text>
          {l.notes ? <Text style={s.subtitle}>{l.notes}</Text> : null}
          {l.state === "needed" ? (
            <Button
              title="Review for basket"
              secondary
              onPress={() => setBasket(l)}
            />
          ) : null}
          {l.state === "basket" ? (
            <Button
              title="Return to needed"
              secondary
              disabled={task.busy}
              onPress={() =>
                task.run(async () => {
                  await request("/api/kitchen/lines/" + l.id, "PATCH", {
                    revision: l.revision,
                    state: "needed",
                  });
                  await refresh();
                })
              }
            />
          ) : null}
          {l.state !== "purchased" ? (
            <Button
              title="Remove from list"
              secondary
              disabled={task.busy}
              onPress={() =>
                confirm(
                  "Remove shopping item?",
                  "This does not change inventory.",
                  () =>
                    task.run(async () => {
                      await request("/api/kitchen/lines/" + l.id, "DELETE", {});
                      await refresh();
                    }),
                )
              }
            />
          ) : null}
        </Card>
      ))}
      {!lines.length ? (
        <Text style={s.subtitle}>
          Add a product above or generate needs from your meal plan.
        </Text>
      ) : null}
      {pending.length ? (
        <Button
          title={"Confirm purchased (" + pending.length + ")"}
          disabled={task.busy}
          onPress={() =>
            confirm(
              "Have you finished checkout?",
              "Add the reviewed basket quantities to household inventory. Confirm only after paying for these items.",
              () =>
                task.run(async () => {
                  await request(
                    "/api/kitchen/lists/" + id + "/checkout",
                    "POST",
                    { confirmed: true, line_ids: pending.map((l) => l.id) },
                  );
                  await refresh();
                }),
            )
          }
        />
      ) : null}
      <Modal
        visible={!!basket}
        animationType="slide"
        onRequestClose={() => setBasket(null)}
      >
        {basket ? (
          <Page title="Review basket item" description={basket.product.name}>
            <Button title="Cancel" secondary onPress={() => setBasket(null)} />
            <Form
              saveLabel="Mark in basket"
              initial={{
                purchase_qty: basket.quantity,
                purchase_unit: basket.unit,
                location: "Pantry",
              }}
              fields={[
                {
                  key: "purchase_qty",
                  label: "Inventory quantity you are buying",
                  numeric: true,
                },
                {
                  key: "purchase_unit",
                  label: "Inventory unit (each, can, g…)",
                },
                { key: "purchase_weight", label: "Package size" },
                { key: "location", label: "Storage location" },
              ]}
              onSave={async (d) => {
                await request("/api/kitchen/lines/" + basket.id, "PATCH", {
                  ...d,
                  purchase_qty: Number(d.purchase_qty),
                  revision: basket.revision,
                  state: "basket",
                });
                await refresh();
                setBasket(null);
              }}
            />
          </Page>
        ) : null}
      </Modal>
    </Page>
  );
}
