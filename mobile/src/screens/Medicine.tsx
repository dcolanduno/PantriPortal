import React, { useEffect, useState } from "react";
import { Linking, Modal, Switch, Text, View } from "react-native";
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
  type FieldSpec,
} from "../ui";
import { Scanner } from "./Inventory";
const parser = require("../../../app/prescription-label.js");
const fields: Record<string, FieldSpec[]> = {
  doctor: [
    { key: "name", label: "Doctor name" },
    { key: "specialty", label: "Specialty" },
    { key: "practice", label: "Practice" },
    { key: "phone", label: "Office phone" },
    { key: "email", label: "Email" },
    { key: "address", label: "Office address", multiline: true },
    { key: "notes", label: "Notes", multiline: true },
  ],
  prescription: [
    { key: "name", label: "Medicine name" },
    { key: "strength", label: "Strength" },
    { key: "directions", label: "Directions", multiline: true },
    { key: "quantity", label: "Quantity", numeric: true },
    { key: "unit", label: "Unit" },
    { key: "refills_remaining", label: "Refills remaining", numeric: true },
    { key: "next_refill", label: "Next refill (YYYY-MM-DD)" },
    { key: "last_filled", label: "Last filled (YYYY-MM-DD)" },
    { key: "expires", label: "Prescription expires (YYYY-MM-DD)" },
    { key: "bottle_expires", label: "Bottle expires (YYYY-MM-DD)" },
    { key: "ndc", label: "NDC" },
    { key: "product_gtin", label: "Package GTIN" },
    { key: "product_lot", label: "Lot" },
    { key: "product_serial", label: "Serial" },
    { key: "rx_number", label: "Pharmacy prescription number" },
    { key: "label_prescriber", label: "Prescriber name" },
    { key: "pharmacy", label: "Pharmacy" },
    { key: "pharmacy_phone", label: "Pharmacy phone" },
    { key: "pharmacy_address", label: "Pharmacy address" },
    { key: "notes", label: "Notes", multiline: true },
  ],
  appointment: [
    { key: "name", label: "Appointment name" },
    { key: "starts", label: "Local date and time (YYYY-MM-DDTHH:MM)" },
    { key: "timezone", label: "Time zone (e.g. America/New_York)" },
    { key: "location", label: "Location" },
    { key: "phone", label: "Phone" },
    { key: "notes", label: "Notes", multiline: true },
  ],
};
export default function Medicine() {
  const [state, setState] = useState<any>({ records: [], pharmacy: [] }),
    [edit, setEdit] = useState<any>(null),
    [kind, setKind] = useState("prescription"),
    [scan, setScan] = useState(false),
    [search, setSearch] = useState(""),
    [results, setResults] = useState<any[]>([]),
    [benefits, setBenefits] = useState(false),
    [labelRecord, setLabelRecord] = useState<any>(null);
  const task = useTask();
  async function load() {
    await task.run(async () => setState(await request("/api/medicine/state")));
  }
  useEffect(() => {
    load();
  }, []);
  if (scan)
    return (
      <Scanner
        onClose={() => setScan(false)}
        onCode={(code, type) => {
          setScan(false);
          task.run(async () => {
            const parsed = parser.parseBarcode(
              code,
              (
                {
                  ean13: "EAN_13",
                  ean8: "EAN_8",
                  upc_a: "UPC_A",
                  upc_e: "UPC_E",
                  code128: "CODE_128",
                  datamatrix: "DATA_MATRIX",
                } as Record<string, string>
              )[type] || type.toUpperCase(),
            );
            if (!parsed.standard || (!parsed.gtin && !parsed.ndc))
              throw new Error(
                "This is not a supported medicine package identifier. Enter the NDC manually; pharmacy tracking barcodes are not medicine identifiers.",
              );
            const result = await request(
              "/api/medicine/search/" + (parsed.gtin ? "gtin" : "ndc"),
              "POST",
              { code: parsed.gtin || parsed.ndc },
            );
            const p = result.results?.length === 1 ? result.results[0] : null;
            setEdit({
              kind: "prescription",
              scan_warning: !p
                ? "No unique catalog match was found. Check the package and enter the exact medicine and strength manually."
                : "",
              name: p?.name || "",
              strength: p?.strength || "",
              ndc: p?.ndc || parsed.ndc || "",
              product_gtin: parsed.gtin || "",
              product_lot: parsed.lot || "",
              product_serial: parsed.serial || "",
              bottle_expires: parsed.expires || "",
            });
          });
        }}
      />
    );
  return (
    <Page
      title={state.cabinet?.name || "My medicine cabinet"}
      description="Personal records are visible only to you. Review package matches before saving."
      onRefresh={load}
      refreshing={task.busy}
    >
      <View style={s.row}>
        {["prescription", "doctor", "appointment"].map((k) => (
          <Button
            key={k}
            title={
              k === "prescription"
                ? "Prescriptions"
                : k === "doctor"
                  ? "Doctors"
                  : "Appointments"
            }
            secondary={kind !== k}
            onPress={() => {
              setKind(k);
              setResults([]);
              setSearch("");
            }}
          />
        ))}
      </View>
      <Button
        title={"Add " + kind}
        onPress={() =>
          setEdit({
            kind,
            timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
          })
        }
      />
      {kind === "prescription" ? (
        <Button
          title="Scan medicine package"
          secondary
          onPress={() => setScan(true)}
        />
      ) : null}
      <Button
        title="Benefits & saved quotes"
        secondary
        onPress={() => setBenefits(true)}
      />
      {kind !== "appointment" ? (
        <Card>
          <Field
            label={
              kind === "doctor"
                ? "Search doctor directory"
                : "Search medicine names"
            }
            value={search}
            onChangeText={setSearch}
          />
          <Button
            title="Search reference directory"
            secondary
            disabled={search.length < 3 || task.busy}
            onPress={() =>
              task.run(async () =>
                setResults(
                  (
                    await request(
                      "/api/medicine/search/" +
                        (kind === "doctor" ? "doctors" : "drugs"),
                      "POST",
                      { term: search },
                    )
                  ).results || [],
                ),
              )
            }
          />
          {results.slice(0, 12).map((r, i) => (
            <View key={i} style={{ gap: 8 }}>
              <Text style={s.text}>{r.name}</Text>
              <Button
                title="Review match"
                secondary
                onPress={() => {
                  setEdit({ ...r, kind });
                  setResults([]);
                }}
              />
            </View>
          ))}
        </Card>
      ) : null}
      <ErrorText error={task.error} />
      <Busy busy={task.busy} />
      {state.records
        .filter((r: any) => r.kind === kind)
        .map((r: any) => (
          <Card key={r.id}>
            <Text style={s.h2}>
              {r.name}
              {r.archived ? " · Archived" : ""}
            </Text>
            <Text style={s.text}>
              {kind === "prescription"
                ? [
                    r.strength,
                    r.directions,
                    r.next_refill ? "Refill " + r.next_refill : "",
                  ]
                    .filter(Boolean)
                    .join("\n")
                : kind === "appointment"
                  ? [r.starts, r.timezone, r.location].join("\n")
                  : [r.specialty, r.practice, r.address]
                      .filter(Boolean)
                      .join("\n")}
            </Text>
            <View style={s.row}>
              <Button
                title="View / edit"
                secondary
                onPress={() => setEdit(r)}
              />
              {r.kind === "prescription" ? (
                <Button
                  title="Read product label"
                  secondary
                  onPress={() => setLabelRecord(r)}
                />
              ) : null}
              {r.phone || r.pharmacy_phone ? (
                <Button
                  title="Call"
                  secondary
                  onPress={() =>
                    Linking.openURL(
                      "tel:" +
                        String(r.phone || r.pharmacy_phone).replace(
                          /[^+\d]/g,
                          "",
                        ),
                    )
                  }
                />
              ) : null}
              {r.address || r.location ? (
                <Button
                  title="Directions"
                  secondary
                  onPress={() =>
                    Linking.openURL(
                      "https://www.google.com/maps/dir/?api=1&destination=" +
                        encodeURIComponent(r.address || r.location),
                    )
                  }
                />
              ) : null}
            </View>
          </Card>
        ))}
      {!state.records.some((r: any) => r.kind === kind) && !task.busy ? (
        <Text style={s.subtitle}>
          No {kind} records yet. Add one above to keep it close at hand.
        </Text>
      ) : null}
      <Modal
        visible={!!edit}
        animationType="slide"
        onRequestClose={() => setEdit(null)}
      >
        {edit ? (
          <MedicineEditor
            record={edit}
            doctors={state.records.filter((r: any) => r.kind === "doctor")}
            onClose={() => setEdit(null)}
            onSaved={async () => {
              setEdit(null);
              await load();
            }}
          />
        ) : null}
      </Modal>
      <Modal
        visible={!!labelRecord}
        animationType="slide"
        onRequestClose={() => setLabelRecord(null)}
      >
        {labelRecord ? (
          <LabelReader
            record={labelRecord}
            onClose={() => setLabelRecord(null)}
          />
        ) : null}
      </Modal>
      <Modal
        visible={benefits}
        animationType="slide"
        onRequestClose={() => setBenefits(false)}
      >
        {benefits ? <Benefits onClose={() => setBenefits(false)} /> : null}
      </Modal>
    </Page>
  );
}
function MedicineEditor({
  record,
  doctors,
  onClose,
  onSaved,
}: {
  record: any;
  doctors: any[];
  onClose: () => void;
  onSaved: () => Promise<void>;
}) {
  const [archived, setArchived] = useState(!!record.archived),
    [doctor, setDoctor] = useState(record.doctor_id || "");
  return (
    <Page
      title={"Review " + record.kind}
      description="Reference matches and barcode details need your confirmation. They do not replace medical advice."
    >
      <Button title="Close" secondary onPress={onClose} />
      {record.scan_warning ? (
        <Text style={s.error}>{record.scan_warning}</Text>
      ) : null}
      {record.kind !== "doctor" ? (
        <Card>
          <Text style={s.h2}>Linked doctor</Text>
          <Button
            title="No linked doctor"
            secondary={doctor !== ""}
            onPress={() => setDoctor("")}
          />
          {doctors.map((d) => (
            <Button
              key={d.id}
              title={d.name}
              secondary={doctor !== d.id}
              onPress={() => setDoctor(d.id)}
            />
          ))}
        </Card>
      ) : null}
      <View style={s.row}>
        <Text style={s.text}>Archived</Text>
        <Switch value={archived} onValueChange={setArchived} />
      </View>
      <Form
        initial={record}
        fields={fields[record.kind]}
        saveLabel="Confirm and save"
        onSave={async (d) => {
          await request(
            "/api/medicine/records" + (record.id ? "/" + record.id : ""),
            record.id ? "PUT" : "POST",
            { ...record, ...d, kind: record.kind, archived, doctor_id: doctor },
          );
          await onSaved();
        }}
      />
    </Page>
  );
}
function Benefits({ onClose }: { onClose: () => void }) {
  const [state, setState] = useState<any>({ programs: [], quotes: [] }),
    [edit, setEdit] = useState<any>(null);
  const task = useTask();
  async function refresh() {
    setState(await request("/api/medicine/benefits/state"));
  }
  useEffect(() => {
    task.run(refresh);
  }, []);
  return (
    <Page
      title="Benefits & quotes"
      description="Your private benefit cards and saved prescription quotes."
    >
      <Button title="Close" secondary onPress={onClose} />
      <ErrorText error={task.error} />
      <Button title="Add benefit card" onPress={() => setEdit({})} />
      {state.programs.map((p: any) => (
        <Card key={p.id}>
          <Text style={s.h2}>{p.name}</Text>
          <Text style={s.text}>
            {p.plan} · {p.category}
          </Text>
          <Button
            title="View / edit card"
            secondary
            onPress={() => setEdit(p)}
          />
        </Card>
      ))}
      {state.quotes.map((q: any) => (
        <Card key={q.id}>
          <Text style={s.h2}>{q.prescription_name || q.pharmacy}</Text>
          <Text style={s.text}>
            {q.amount} USD · {q.quoted_on} · {q.source}
          </Text>
          <Text style={s.subtitle}>
            Saved observed price; confirm current price and eligibility with the
            provider.
          </Text>
        </Card>
      ))}
      <Modal
        visible={!!edit}
        animationType="slide"
        onRequestClose={() => setEdit(null)}
      >
        {edit ? (
          <Page title="Benefit card">
            <Button title="Cancel" secondary onPress={() => setEdit(null)} />
            <Form
              initial={{ category: "insurance", ...edit }}
              fields={[
                { key: "name", label: "Program name" },
                {
                  key: "category",
                  label: "Category (insurance, discount, assistance)",
                },
                { key: "plan", label: "Plan" },
                { key: "member_id", label: "Member ID" },
                { key: "group_number", label: "Group number" },
                { key: "rxbin", label: "Rx BIN" },
                { key: "rxpcn", label: "Rx PCN" },
                { key: "phone", label: "Phone" },
                { key: "website", label: "Website" },
                { key: "notes", label: "Notes", multiline: true },
              ]}
              onSave={async (d) => {
                await request(
                  "/api/medicine/benefits/programs" +
                    (edit.id ? "/" + edit.id : ""),
                  edit.id ? "PUT" : "POST",
                  { ...edit, ...d },
                );
                await refresh();
                setEdit(null);
              }}
            />
          </Page>
        ) : null}
      </Modal>
    </Page>
  );
}

function LabelReader({
  record,
  onClose,
}: {
  record: any;
  onClose: () => void;
}) {
  const [options, setOptions] = useState<any[]>([]),
    [label, setLabel] = useState<any>(null);
  const task = useTask();
  useEffect(() => {
    task.run(async () => {
      const r = await request("/api/medicine/drug-labels", "POST", {
        name: record.catalog_name || record.name,
        rxcui: record.rxcui || "",
      });
      setOptions(r.results || []);
    });
  }, []);
  return (
    <Page
      title="Product labeling"
      description="Match the manufacturer and product before reading. Label information does not replace your prescriber’s directions or pharmacist’s advice."
    >
      <Button title="Close label reader" secondary onPress={onClose} />
      <Busy busy={task.busy} />
      <ErrorText error={task.error} />
      {!label ? (
        options.map((o) => (
          <Card key={o.id}>
            <Text style={s.h2}>
              {[...(o.brand || []), ...(o.generic || [])].join(" / ")}
            </Text>
            <Text style={s.text}>
              {(o.manufacturer || []).join(", ")} · {(o.route || []).join(", ")}
            </Text>
            <Text style={s.subtitle}>
              NDC: {(o.product_ndc || []).join(", ")}
            </Text>
            <Button
              title="Read this label"
              secondary
              disabled={task.busy}
              onPress={() =>
                task.run(async () => {
                  const d = await request("/api/medicine/drug-label", "POST", {
                    id: o.id,
                  });
                  if (!d.label)
                    throw new Error("This label is no longer available.");
                  setLabel(d.label);
                })
              }
            />
          </Card>
        ))
      ) : (
        <>
          <Text style={s.subtitle}>
            {label.source} · Effective {label.effective_time}
          </Text>
          <Button
            title="Choose another product"
            secondary
            onPress={() => setLabel(null)}
          />
          {label.sections.map((section: any) => (
            <Card key={section.key}>
              <Text style={s.h2}>{section.title}</Text>
              <Text selectable style={s.text}>
                {section.text}
              </Text>
            </Card>
          ))}
        </>
      )}
      {!task.busy && !options.length && !label ? (
        <Text style={s.text}>
          No matching product labels were found. Check the exact product with
          your pharmacist.
        </Text>
      ) : null}
    </Page>
  );
}
