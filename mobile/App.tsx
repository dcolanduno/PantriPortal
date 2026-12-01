import React, { useEffect, useState } from "react";
import {
  AppState,
  BackHandler,
  Image,
  Linking,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { SafeAreaProvider, SafeAreaView } from "react-native-safe-area-context";
import { StatusBar } from "expo-status-bar";
import { restore, request, signIn, onExpired, type User } from "./src/api";
import {
  Button,
  Card,
  Page,
  Field,
  Form,
  ErrorText,
  Busy,
  color,
  s,
  useTask,
} from "./src/ui";
import Inventory from "./src/screens/Inventory";
import Recipes from "./src/screens/Recipes";
import Planning from "./src/screens/Planning";
import Medicine from "./src/screens/Medicine";
import Account from "./src/screens/Account";
const tabs = [
  "Home",
  "Inventory",
  "Recipes",
  "Plan & shop",
  "Medicine",
  "Account",
] as const;
type Tab = (typeof tabs)[number];
export default function App() {
  const [user, setUser] = useState<User | null>(null),
    [loading, setLoading] = useState(true),
    [failure, setFailure] = useState(""),
    [tab, setTab] = useState<Tab>("Home");
  async function boot() {
    setLoading(true);
    setFailure("");
    try {
      await restore();
      const u = await request<User>("/api/me");
      setUser(u.name ? u : null);
    } catch (e) {
      setFailure(e instanceof Error ? e.message : "Could not connect.");
    } finally {
      setLoading(false);
    }
  }
  useEffect(() => {
    onExpired(() => {
      setUser(null);
      setTab("Home");
    });
    boot();
  }, []);
  useEffect(() => {
    const b = BackHandler.addEventListener("hardwareBackPress", () => {
      if (tab !== "Home") {
        setTab("Home");
        return true;
      }
      return false;
    });
    return () => b.remove();
  }, [tab]);
  // Hide sensitive content in app-switcher snapshots while backgrounded.
  const [active, setActive] = useState(AppState.currentState === "active");
  useEffect(() => {
    const sub = AppState.addEventListener("change", (v) =>
      setActive(v === "active"),
    );
    return () => sub.remove();
  }, []);
  return (
    <SafeAreaProvider>
      <SafeAreaView style={{ flex: 1, backgroundColor: color.paper }}>
        <StatusBar style="dark" />
        {loading ? (
          <Page title="PantriPortal">
            <Busy busy />
          </Page>
        ) : failure ? (
          <Page
            title="Let’s reconnect"
            description="Your saved household data stays on PantriPortal."
          >
            <ErrorText error={failure} />
            <Button title="Try again" onPress={boot} />
          </Page>
        ) : !user ? (
          <Login
            onSignedIn={(u) => {
              setUser(u);
              setTab("Home");
            }}
          />
        ) : (
          <View style={{ flex: 1 }}>
            <View style={{ flex: 1 }} key={user.name}>
              {tab === "Home" ? (
                <Home user={user} navigate={setTab} />
              ) : tab === "Inventory" ? (
                <Inventory />
              ) : tab === "Recipes" ? (
                <Recipes user={user} />
              ) : tab === "Plan & shop" ? (
                <Planning />
              ) : tab === "Medicine" ? (
                <Medicine />
              ) : (
                <Account
                  user={user}
                  onLogout={() => {
                    setUser(null);
                    setTab("Home");
                  }}
                />
              )}
            </View>
            <View accessibilityRole="tablist" style={styles.tabs}>
              {tabs.map((t) => (
                <Pressable
                  key={t}
                  accessibilityRole="tab"
                  accessibilityState={{ selected: tab === t }}
                  onPress={() => setTab(t)}
                  style={[
                    styles.tab,
                    tab === t && { backgroundColor: "#DBE9D8" },
                  ]}
                >
                  <Text
                    style={[styles.tabText, tab === t && { fontWeight: "800" }]}
                  >
                    {t}
                  </Text>
                </Pressable>
              ))}
            </View>
          </View>
        )}
        {!active ? (
          <View style={styles.shield}>
            <Image
              source={require("./assets/icon.png")}
              style={{ width: 100, height: 100 }}
            />
            <Text style={s.h2}>PantriPortal</Text>
          </View>
        ) : null}
      </SafeAreaView>
    </SafeAreaProvider>
  );
}
function Login({ onSignedIn }: { onSignedIn: (user: User) => void }) {
  const [register, setRegister] = useState(false);
  return (
    <Page
      title="A home for the everyday"
      description="Your pantry, plans and peace of mind. Together in PantriPortal."
    >
      <Image
        source={require("./assets/icon.png")}
        style={{
          width: 100,
          height: 100,
          alignSelf: "center",
          borderRadius: 22,
        }}
      />
      <Card>
        <Text style={s.h2}>
          {register ? "Make yourself at home" : "Welcome back"}
        </Text>
        <Form
          key={String(register)}
          saveLabel={register ? "Create account" : "Sign in"}
          fields={[
            {
              key: "name",
              label: register ? "Username (optional)" : "Username or email",
              maxLength: register ? 40 : 254,
            },
            {
              key: "password",
              label: "Password (at least 12 characters)",
              secret: true,
              maxLength: 128,
            },
            ...(register
              ? [
                  { key: "email", label: "Email address", maxLength: 254 },
                  {
                    key: "join_code",
                    label: "Household invite code (optional)",
                    maxLength: 30,
                  },
                ]
              : []),
          ]}
          onSave={async (d) =>
            onSignedIn(
              await signIn(
                (d.name || "").trim().toLowerCase(),
                d.password,
                register,
                d.join_code || "",
                d.email || "",
              ),
            )
          }
        />
        {!register && (
          <Button
            title="Forgot password?"
            secondary
            onPress={() => Linking.openURL("https://www.pantriportal.com/#forgot-password")}
          />
        )}
        <Button
          title={
            register
              ? "Already have an account? Sign in"
              : "New here? Create an account"
          }
          secondary
          onPress={() => setRegister(!register)}
        />
      </Card>
      <Text style={s.subtitle}>
        Create your own household or join an existing one with its invite code.
        New members need household approval.
      </Text>
      <Button
        title="Privacy & account deletion"
        secondary
        onPress={() =>
          Linking.openURL("https://www.pantriportal.com/mobile-privacy.html")
        }
      />
      <Text style={[s.subtitle, { textAlign: "center" }]}>
        PantriPortal · Batpig Studios
      </Text>
    </Page>
  );
}
function Home({
  user,
  navigate,
}: {
  user: User;
  navigate: (tab: Tab) => void;
}) {
  const [counts, setCounts] = useState<any>(null);
  const task = useTask();
  useEffect(() => {
    task.run(async () => {
      const [i, p] = await Promise.all([
        request("/api/items"),
        request("/api/kitchen/plans"),
      ]);
      setCounts({ items: i.items.length, plans: p.plans.length });
    });
  }, []);
  return (
    <Page
      title={"Hello, " + user.name}
      description={user.home_name || "Make room for a calmer everyday."}
    >
      <Card>
        <Text style={s.subtitle}>AT A GLANCE</Text>
        <Text style={{ fontSize: 38, fontWeight: "700", color: color.green }}>
          {counts ? counts.items : "—"} <Text style={s.h2}>items at home</Text>
        </Text>
        <Text style={s.text}>{counts ? counts.plans : "—"} meals planned</Text>
        <Button
          title="Explore your inventory"
          onPress={() => navigate("Inventory")}
        />
      </Card>
      <ErrorText error={task.error} />
      {[
        [
          "Recipes",
          "Something worth making",
          "Save favorites and cook one step at a time.",
        ],
        [
          "Plan & shop",
          "A little planning goes a long way",
          "Build your week and bring home just what you need.",
        ],
        [
          "Medicine",
          "Keep the important things close",
          "Your private prescriptions, doctors and appointments.",
        ],
        [
          "Account",
          "Your home, together",
          "Invite your household and manage preferences.",
        ],
      ].map(([t, title, copy]) => (
        <Card key={t}>
          <Text style={s.h2}>{title}</Text>
          <Text style={s.subtitle}>{copy}</Text>
          <Button
            title={"Open " + t.toLowerCase()}
            secondary
            onPress={() => navigate(t as Tab)}
          />
        </Card>
      ))}
    </Page>
  );
}
const styles = StyleSheet.create({
  tabs: {
    flexDirection: "row",
    flexWrap: "wrap",
    padding: 6,
    gap: 3,
    borderTopWidth: 1,
    borderColor: color.line,
    backgroundColor: color.white,
  },
  tab: {
    flexGrow: 1,
    paddingHorizontal: 8,
    paddingVertical: 14,
    minHeight: 48,
    borderRadius: 12,
    alignItems: "center",
  },
  tabText: { fontSize: 12, color: color.ink },
  shield: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: color.paper,
    alignItems: "center",
    justifyContent: "center",
    gap: 20,
  },
});
