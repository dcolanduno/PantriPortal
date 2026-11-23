import React, { useEffect, useState } from "react";
import { AppState, Image, Modal, Switch, Text, View } from "react-native";
import * as ImagePicker from "expo-image-picker";
import { CameraView, useCameraPermissions } from "expo-camera";
import { request, photoSource } from "../api";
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
export function Scanner({
  onCode,
  onClose,
}: {
  onCode: (code: string, type: string) => void;
  onClose: () => void;
}) {
  const [permission, ask] = useCameraPermissions();
  const [scanned, setScanned] = useState(false);
  const [active, setActive] = useState(AppState.currentState === "active");
  useEffect(() => {
    const sub = AppState.addEventListener("change", (v) =>
      setActive(v === "active"),
    );
    return () => sub.remove();
  }, []);
  return (
    <Page
      title="Scan a barcode"
      description="Center the package barcode in the camera. Review the result before saving."
    >
      <Button title="Cancel scanning" secondary onPress={onClose} />
      {!permission?.granted ? (
        <>
          <Text style={s.text}>
            Camera access is needed only while scanning.
          </Text>
          <Button title="Allow camera" onPress={() => ask()} />
          {permission && !permission.canAskAgain ? (
            <Text style={s.text}>
              Enable camera access in your phone’s Settings, or enter the code
              manually.
            </Text>
          ) : null}
        </>
      ) : active ? (
        <CameraView
          style={{ height: 380, borderRadius: 18 }}
          facing="back"
          barcodeScannerSettings={{
            barcodeTypes: [
              "ean13",
              "ean8",
              "upc_a",
              "upc_e",
              "code128",
              "datamatrix",
              "qr",
            ],
          }}
          onBarcodeScanned={
            scanned
              ? undefined
              : (r) => {
                  setScanned(true);
                  onCode(r.data, r.type);
                }
          }
        />
      ) : null}
    </Page>
  );
}
export default function Inventory() {
  const [items, setItems] = useState<any[]>([]),
    [query, setQuery] = useState(""),
    [mode, setMode] = useState<"kitchen" | "home">("kitchen");
  const [edit, setEdit] = useState<any>(null),
    [scan, setScan] = useState(false),
    [loaded, setLoaded] = useState(false);
  const task = useTask();
  async function load() {
    await task.run(async () => {
      setItems((await request("/api/items")).items);
      setLoaded(true);
    });
  }
  useEffect(() => {
    load();
  }, []);
  async function mutate(path: string, method: string, body: unknown) {
    await request(path, method, body);
    setItems((await request("/api/items")).items);
  }
  if (scan)
    return (
      <Scanner
        onClose={() => setScan(false)}
        onCode={(code) => {
          setScan(false);
          task.run(async () => {
            const result = await request(
              "/api/products?barcode=" +
                encodeURIComponent(code) +
                "&source=" +
                (mode === "kitchen" ? "food" : "products"),
            );
            const product = result.products?.[0];
            setEdit({
              ...product,
              barcode: code,
              qty: 1,
              is_food: mode === "kitchen",
              location: mode === "kitchen" ? "Pantry" : "Utility closet",
              warnings: result.warnings?.join("\n"),
            });
          });
        }}
      />
    );
  return (
    <Page
      title="Your inventory"
      description="A little order. A lot less waste."
      refreshing={task.busy}
      onRefresh={load}
    >
      <View style={s.row}>
        <Button
          title="Kitchen"
          secondary={mode !== "kitchen"}
          onPress={() => setMode("kitchen")}
        />
        <Button
          title="Home"
          secondary={mode !== "home"}
          onPress={() => setMode("home")}
        />
      </View>
      <Field label="Search inventory" value={query} onChangeText={setQuery} />
      <View style={s.row}>
        <Button
          title="Add item"
          onPress={() =>
            setEdit({
              qty: 1,
              unit: "each",
              location: mode === "kitchen" ? "Pantry" : "Utility closet",
              is_food: mode === "kitchen",
            })
          }
        />
        <Button title="Scan barcode" secondary onPress={() => setScan(true)} />
      </View>
      <ErrorText error={task.error} />
      <Busy busy={task.busy} />
      {loaded &&
      !items.some((i) => (i.is_food !== false) === (mode === "kitchen")) ? (
        <Card>
          <Text style={s.h2}>Room for something good</Text>
          <Text style={s.text}>
            Add your first {mode === "kitchen" ? "pantry" : "home"} item or scan
            its barcode.
          </Text>
        </Card>
      ) : null}
      {items
        .filter(
          (i) =>
            (i.is_food !== false) === (mode === "kitchen") &&
            `${i.name} ${i.brand} ${i.location}`
              .toLowerCase()
              .includes(query.toLowerCase()),
        )
        .map((i) => (
          <Card key={i.id}>
            {photoSource(i.image || "") ? (
              <Image
                source={photoSource(i.image)}
                style={{ height: 130, borderRadius: 12 }}
                resizeMode="contain"
                accessibilityLabel={i.name}
              />
            ) : null}
            <Text style={s.h2}>{i.name}</Text>
            <Text style={s.subtitle}>
              {i.brand} · {i.location}
            </Text>
            <Text style={s.text}>
              {i.qty} {i.unit}
              {i.bestBy ? " · Best by " + i.bestBy : ""}
            </Text>
            <View style={s.row}>
              <Button
                title="Use one"
                secondary
                disabled={task.busy || i.qty <= 0}
                onPress={() =>
                  task.run(() =>
                    mutate("/api/items/" + i.id + "/adjust", "POST", {
                      delta: -1,
                    }),
                  )
                }
              />
              <Button
                title="Add one"
                secondary
                disabled={task.busy}
                onPress={() =>
                  task.run(() =>
                    mutate("/api/items/" + i.id + "/adjust", "POST", {
                      delta: 1,
                    }),
                  )
                }
              />
              <Button title="Edit" secondary onPress={() => setEdit(i)} />
            </View>
          </Card>
        ))}
      <Modal
        visible={!!edit}
        animationType="slide"
        onRequestClose={() => setEdit(null)}
      >
        {edit ? (
          <ItemEditor
            item={edit}
            onCancel={() => setEdit(null)}
            onSave={async (d) => {
              await mutate(
                "/api/items" + (edit.id ? "/" + edit.id : ""),
                edit.id ? "PUT" : "POST",
                d,
              );
              setEdit(null);
            }}
            onDelete={
              edit.id
                ? () =>
                    confirm(
                      "Delete item?",
                      "This removes this inventory entry from your household.",
                      () =>
                        task.run(async () => {
                          await mutate("/api/items/" + edit.id, "DELETE", {});
                          setEdit(null);
                        }),
                      true,
                    )
                : undefined
            }
          />
        ) : null}
      </Modal>
    </Page>
  );
}
function ItemEditor({
  item,
  onCancel,
  onSave,
  onDelete,
}: {
  item: any;
  onCancel: () => void;
  onSave: (data: any) => Promise<void>;
  onDelete?: () => void;
}) {
  const [image, setImage] = useState(item.image || "");
  const [food, setFood] = useState(item.is_food !== false);
  const photo = useTask();
  async function pick(camera: boolean) {
    await photo.run(async () => {
      if (
        camera &&
        !(await ImagePicker.requestCameraPermissionsAsync()).granted
      )
        throw new Error(
          "Allow camera access in Settings, or choose an existing photo.",
        );
      const options: ImagePicker.ImagePickerOptions = {
        mediaTypes: ["images"],
        base64: true,
        quality: 0.65,
        allowsEditing: true,
      };
      const result = camera
        ? await ImagePicker.launchCameraAsync(options)
        : await ImagePicker.launchImageLibraryAsync(options);
      if (!result.canceled) {
        const asset = result.assets[0];
        if (!asset.base64) throw new Error("Photo could not be read.");
        if (asset.base64.length > 1_800_000)
          throw new Error(
            "Choose a smaller photo (under about 1.3 MB) to upload.",
          );
        const uploaded = await request("/api/upload", "POST", {
          image:
            "data:" +
            (asset.mimeType || "image/jpeg") +
            ";base64," +
            asset.base64,
        });
        setImage(uploaded.image);
      }
    });
  }
  return (
    <Page title={item.id ? "Edit item" : "Add an item"}>
      <Button title="Close" secondary onPress={onCancel} />
      {item.warnings ? <Text style={s.subtitle}>{item.warnings}</Text> : null}
      <View style={s.row}>
        <Text style={s.text}>Kitchen item</Text>
        <Switch value={food} onValueChange={setFood} />
      </View>
      <View style={s.row}>
        <Button
          title="Choose photo"
          secondary
          disabled={photo.busy}
          onPress={() => pick(false)}
        />
        <Button
          title="Take photo"
          secondary
          disabled={photo.busy}
          onPress={() => pick(true)}
        />
      </View>
      <ErrorText error={photo.error} />
      {image ? <Text style={s.subtitle}>Photo ready to save</Text> : null}
      <Form
        initial={item}
        fields={[
          { key: "name", label: "Item name", maxLength: 160 },
          { key: "brand", label: "Brand", maxLength: 160 },
          { key: "qty", label: "Quantity", numeric: true },
          { key: "unit", label: "Unit (each, can, g…)", maxLength: 40 },
          { key: "location", label: "Storage location", maxLength: 80 },
          { key: "bestBy", label: "Best-by date (YYYY-MM-DD)" },
          { key: "barcode", label: "Barcode", maxLength: 14 },
          { key: "cost", label: "Cost", numeric: true },
          { key: "notes", label: "Notes", multiline: true, maxLength: 1500 },
        ]}
        onSave={(d) =>
          onSave({
            ...item,
            ...d,
            qty: Number(d.qty),
            cost: Number(d.cost || 0),
            image,
            is_food: food,
          })
        }
      />
      {onDelete ? (
        <Button title="Delete item" danger onPress={onDelete} />
      ) : null}
    </Page>
  );
}
