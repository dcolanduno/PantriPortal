import React, { useEffect, useState } from "react";
import { Linking, Modal, Text } from "react-native";
import { request, signOut, clearSession, type User } from "../api";
import {
  Button,
  Card,
  Page,
  Form,
  ErrorText,
  s,
  useTask,
  confirm,
} from "../ui";
export default function Account({
  user,
  onLogout,
}: {
  user: User;
  onLogout: () => void;
}) {
  const [home, setHome] = useState<any>(null),
    [settings, setSettings] = useState<any>(null),
    [deleting, setDeleting] = useState(false),
    [transfer, setTransfer] = useState<any>(null),
    [locations, setLocations] = useState<any[]>([]),
    [showLocations, setShowLocations] = useState(false);
  const task = useTask();
  async function load() {
    await task.run(async () => {
      const [h, p, l] = await Promise.all([
        request("/api/home"),
        request("/api/settings"),
        request("/api/locations"),
      ]);
      setHome(h);
      setSettings(p.settings);
      setLocations(l.locations);
    });
  }
  useEffect(() => {
    load();
  }, []);
  return (
    <Page
      title="Your account"
      description={user.name + " · Batpig Studios"}
      onRefresh={load}
      refreshing={task.busy}
    >
      <ErrorText error={task.error} />
      <Card>
        <Text style={s.h2}>{home?.name || "Your household"}</Text>
        {home?.join_code ? (
          <Text selectable style={s.text}>
            Invite code: {home.join_code}
          </Text>
        ) : null}
        {home?.members.map((m: any) => (
          <Card key={m.id}>
            <Text style={s.text}>
              {m.name} · {m.approved ? m.home_role : "Waiting for approval"}
            </Text>
            {m.approved &&
            m.name !== user.name &&
            home?.home_role === "admin" ? (
              <Button
                title="Transfer household ownership"
                secondary
                onPress={() => setTransfer(m)}
              />
            ) : null}
            {!m.approved && home?.home_role === "admin" ? (
              <>
                <Button
                  title="Approve membership"
                  secondary
                  disabled={task.busy}
                  onPress={() =>
                    task.run(async () => {
                      await request("/api/home/approve", "POST", {
                        id: m.id,
                        action: "approve",
                      });
                      setHome(await request("/api/home"));
                    })
                  }
                />
                <Button
                  title="Deny membership"
                  secondary
                  disabled={task.busy}
                  onPress={() =>
                    confirm(
                      "Deny join request?",
                      "This removes the pending signup.",
                      () =>
                        task.run(async () => {
                          await request("/api/home/approve", "POST", {
                            id: m.id,
                            action: "deny",
                          });
                          setHome(await request("/api/home"));
                        }),
                    )
                  }
                />
              </>
            ) : null}
          </Card>
        ))}
      </Card>
      <Button
        title="Manage storage locations"
        secondary
        onPress={() => setShowLocations(true)}
      />
      {settings ? (
        <Card>
          <Text style={s.h2}>Recipe preferences</Text>
          <Form
            initial={settings}
            fields={[
              { key: "diet", label: "Diet", maxLength: 80 },
              { key: "allergens", label: "Allergens", maxLength: 500 },
              {
                key: "servings",
                label: "Default servings",
                numeric: true,
                maxLength: 3,
              },
              {
                key: "max_time",
                label: "Maximum cooking minutes",
                numeric: true,
                maxLength: 3,
              },
            ]}
            onSave={async (d) => {
              await request("/api/settings", "PUT", { settings: d });
            }}
          />
        </Card>
      ) : null}
      <Button
        title="Privacy & account deletion"
        secondary
        onPress={() =>
          Linking.openURL("https://www.pantriportal.com/mobile-privacy.html")
        }
      />
      {user.permissions?.length ? (
        <Card>
          <Text style={s.h2}>Administration</Text>
          <Text style={s.text}>
            Your existing administrator permissions are preserved. Use the
            secure website for backups, diagnostics, audit and role management.
          </Text>
          <Button
            title="Open administration website"
            secondary
            onPress={() => Linking.openURL("https://www.pantriportal.com/")}
          />
        </Card>
      ) : null}
      <Button
        title="Sign out"
        disabled={task.busy}
        onPress={() =>
          task.run(async () => {
            await signOut();
            onLogout();
          })
        }
      />
      <Button
        title="Delete my account"
        danger
        onPress={() => setDeleting(true)}
      />
      <Modal
        visible={deleting}
        animationType="slide"
        onRequestClose={() => setDeleting(false)}
      >
        <Page
          title="Delete your account"
          description="This permanently removes your sign-in, private recipes, meal plans, shopping lists, medicine records and benefit cards. Shared records still used by other approved members and security audit history are retained. A sole active household’s inventory and recipes are deleted. Backups expire under the published retention policy. The protected main administrator cannot be deleted."
        >
          <Button
            title="Keep my account"
            secondary
            onPress={() => setDeleting(false)}
          />
          <Form
            saveLabel="Permanently delete my account"
            fields={[
              { key: "password", label: "Current password", secret: true },
              { key: "confirmation", label: "Type DELETE to confirm" },
            ]}
            onSave={async (d) => {
              await request("/api/mobile/account", "DELETE", d);
              await clearSession();
              onLogout();
            }}
          />
        </Page>
      </Modal>
      <Modal
        visible={!!transfer}
        animationType="slide"
        onRequestClose={() => setTransfer(null)}
      >
        {transfer ? (
          <Page
            title="Transfer household ownership"
            description={
              "Make " +
              transfer.name +
              " a household administrator and change your household role to member. Site-wide administrator roles are unchanged."
            }
          >
            <Button
              title="Cancel transfer"
              secondary
              onPress={() => setTransfer(null)}
            />
            <Form
              saveLabel="Confirm ownership transfer"
              fields={[
                { key: "password", label: "Current password", secret: true },
              ]}
              onSave={async (d) => {
                await request("/api/mobile/household-transfer", "POST", {
                  id: transfer.id,
                  password: d.password,
                });
                setHome(await request("/api/home"));
                setTransfer(null);
              }}
            />
          </Page>
        ) : null}
      </Modal>
      <Modal
        visible={showLocations}
        animationType="slide"
        onRequestClose={() => setShowLocations(false)}
      >
        <Page title="Storage locations">
          <Button
            title="Close locations"
            secondary
            onPress={() => setShowLocations(false)}
          />
          {locations.map((l) => (
            <Card key={l.mode + l.name}>
              <Text style={s.text}>
                {l.name} · {l.mode} · {l.items} items
              </Text>
            </Card>
          ))}
          <Form
            initial={{ mode: "kitchen" }}
            fields={[
              { key: "name", label: "New location name", maxLength: 80 },
              { key: "mode", label: "Mode (kitchen or home)" },
            ]}
            onSave={async (d) => {
              await request("/api/locations", "POST", d);
              setLocations((await request("/api/locations")).locations);
            }}
          />
        </Page>
      </Modal>
    </Page>
  );
}
