import React, { useEffect, useState } from "react";
import { Image, Modal, Pressable, StyleSheet, Text, View } from "react-native";
import { ORIGIN, request, type User } from "../api";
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
const recipeSearch = require("../../../app/web-assets/assets/recipe-search.js");
type SourceOption = { id: string; name: string; logo?: string };

export default function Recipes({ user }: { user: User }) {
  const [recipes, setRecipes] = useState<any[]>([]),
    [query, setQuery] = useState(""),
    [providers, setProviders] = useState<SourceOption[]>([]),
    [source, setSource] = useState(""),
    [showSources, setShowSources] = useState(false),
    [selected, setSelected] = useState<any>(null),
    [create, setCreate] = useState(false),
    [url, setUrl] = useState(""),
    [editing, setEditing] = useState<any>(null);
  const task = useTask();
  async function load() {
    await task.run(async () =>
      setRecipes([
        ...(await request("/api/recipes")).recipes,
        ...require("../../../app/builtin-recipes.json"),
      ]),
    );
  }
  useEffect(() => {
    load();
    let active = true;
    request("/api/signup/recipe-services").then(({ providers }) => {
      if (active) setProviders(providers);
    }).catch(() => {});
    return () => { active = false; };
  }, []);
  const sources: SourceOption[] = [
    { id: "", name: "All sources" },
    ...recipeSearch.sourceOptions(recipes, providers),
  ];
  const currentSource = sources.find((option) => option.id === source) || sources[0];
  const groups = recipeSearch.parse(query);
  const results = recipes.filter((recipe) =>
    (!currentSource.id || recipeSearch.origin(recipe).id === currentSource.id) &&
    recipeSearch.matches(recipe, groups),
  );
  return (
    <Page
      title="Recipes to return to"
      description="Your kitchen’s next chapter."
      onRefresh={load}
      refreshing={task.busy}
    >
      <Field label="Search recipes" value={query} onChangeText={setQuery} maxLength={200} />
      <Text style={s.subtitle}>
        Try chicken AND mushroom for both ingredients, chicken OR tofu for either,
        quotes for a phrase, or -peanuts to exclude a word.
      </Text>
      <Button title={`Recipe source · ${currentSource.name}`} secondary onPress={() => setShowSources(true)} />
      <Modal visible={showSources} animationType="slide" onRequestClose={() => setShowSources(false)}>
        <Page title="Recipe source" description="Choose one source to filter the recipe list.">
          <Button title="Close sources" secondary onPress={() => setShowSources(false)} />
          {sources.map((option) => (
            <Pressable key={option.id} accessibilityRole="radio"
              accessibilityState={{ selected: option.id === currentSource.id }}
              onPress={() => { setSource(option.id); setShowSources(false); }}
              style={searchStyles.source}>
              {option.logo ? <Image source={{ uri: ORIGIN + option.logo }}
                style={searchStyles.logo} accessibilityIgnoresInvertColors /> : null}
              <Text style={s.text}>{option.name}{option.id === currentSource.id ? " ✓" : ""}</Text>
            </Pressable>
          ))}
        </Page>
      </Modal>
      <Text style={s.subtitle} accessibilityLiveRegion="polite">{results.length} of {recipes.length} recipes</Text>
      <Button
        title="Create recipe"
        onPress={() => {
          setEditing(null);
          setCreate(true);
        }}
      />
      <Card>
        <Text style={s.h2}>Save from a website</Text>
        <Field
          label="Public recipe URL"
          value={url}
          onChangeText={setUrl}
          autoCapitalize="none"
          keyboardType="url"
        />
        <Button
          title="Import recipe"
          secondary
          disabled={task.busy || !url}
          onPress={() =>
            task.run(async () => {
              const r = await request("/api/recipes/import-url", "POST", {
                url,
                provider: "other",
                visibility: "personal",
              });
              setRecipes([r.recipe, ...recipes]);
              setUrl("");
            })
          }
        />
      </Card>
      <Busy busy={task.busy} />
      <ErrorText error={task.error} />
      {!recipes.length && !task.busy ? (
        <Text style={s.subtitle}>
          Create a recipe or import a favorite public recipe link to get
          started.
        </Text>
      ) : null}
      {recipes.length > 0 && results.length === 0 ? (
        <Text style={s.subtitle}>No recipes match your search and source filters.</Text>
      ) : null}
      {results.map((r) => (
          <Card key={r.id}>
            <Text style={s.h2}>{r.name}</Text>
            <RecipeSource source={r.attribution} />
            <Text style={s.subtitle}>
              {r.visibility === "personal"
                ? "Only you"
                : r.visibility === "household"
                  ? "Household"
                  : "PantriPortal"}{" "}
              · {r.yield || r.servings + " servings"}
            </Text>
            <Text style={s.text}>{r.description}</Text>
            <Button
              title="Open recipe"
              secondary
              onPress={() => setSelected(r)}
            />
            {r.owner === user.name ? (
              <>
                <Button
                  title="Delete recipe"
                  secondary
                  disabled={task.busy}
                  onPress={() =>
                    confirm(
                      "Delete recipe?",
                      "Saved meal plan snapshots are preserved.",
                      () =>
                        task.run(async () => {
                          await request("/api/recipes/" + r.id, "DELETE", {});
                          setRecipes(recipes.filter((x) => x.id !== r.id));
                        }),
                    )
                  }
                />
                {r.guided ? (
                  <Button
                    title="Edit recipe"
                    secondary
                    disabled={task.busy}
                    onPress={() =>
                      task.run(async () => {
                        const d = await request("/api/kitchen/recipes/" + r.id);
                        setEditing({ ...d.recipe, revision: d.revision });
                        setCreate(true);
                      })
                    }
                  />
                ) : null}
              </>
            ) : null}
          </Card>
        ))}
      <Modal
        visible={!!selected}
        animationType="slide"
        onRequestClose={() => setSelected(null)}
      >
        {selected ? (
          <RecipeDetail recipe={selected} onClose={() => setSelected(null)} />
        ) : null}
      </Modal>
      <Modal
        visible={create}
        animationType="slide"
        onRequestClose={() => setCreate(false)}
      >
        {create ? (
          <RecipeEditor
            initial={editing}
            onClose={() => setCreate(false)}
            onSaved={async () => {
              setCreate(false);
              await load();
            }}
          />
        ) : null}
      </Modal>
    </Page>
  );
}
function RecipeSource({ source }: { source?: { name: string; logo?: string } }) {
  if (!source?.name) return null;
  const localLogo = /^\/web-assets\/assets\/recipe-source-[a-z0-9]+\.png$/.test(source.logo || "");
  return (
    <View style={sourceStyles.row}>
      {localLogo && <Image source={{ uri: ORIGIN + source.logo }} style={sourceStyles.logo} accessible={false} />}
      <Text style={s.subtitle}>from {source.name}</Text>
    </View>
  );
}
const sourceStyles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: 6 },
  logo: { width: 18, height: 18, resizeMode: "contain" },
});
function RecipeDetail({
  recipe: r,
  onClose,
}: {
  recipe: any;
  onClose: () => void;
}) {
  const [step, setStep] = useState(0),
    [planning, setPlanning] = useState(false);
  const task = useTask();
  const steps = r.instructions || [];
  return (
    <Page title={r.name} description={r.description}>
      <RecipeSource source={r.attribution} />
      <Button title="Close recipe" secondary onPress={onClose} />
      <Text style={s.h2}>Ingredients</Text>
      {(r.ingredients || []).map((i: any, n: number) => (
        <Text key={n} style={s.text}>
          • {typeof i === "string" ? i : i.name}
        </Text>
      ))}
      <Card>
        <Text style={s.h2}>
          Cook along · {Math.min(step + 1, steps.length)} / {steps.length}
        </Text>
        <Text style={s.text}>{steps[step] || "No instructions saved."}</Text>
        <View style={s.row}>
          <Button
            title="Previous"
            secondary
            disabled={step === 0}
            onPress={() => setStep(step - 1)}
          />
          <Button
            title="Next step"
            disabled={step >= steps.length - 1}
            onPress={() => setStep(step + 1)}
          />
        </View>
      </Card>
      <Button title="Plan this meal" onPress={() => setPlanning(!planning)} />
      {planning ? (
        <Form
          saveLabel="Add to meal plan"
          initial={{
            date: new Date().toLocaleDateString("en-CA"),
            slot: "Dinner",
            servings: r.servings || 2,
            base_servings: r.servings || 2,
          }}
          fields={[
            { key: "date", label: "Meal date (YYYY-MM-DD)" },
            { key: "slot", label: "Meal (Breakfast, Lunch, Dinner, Snack)" },
            { key: "servings", label: "Planned servings", numeric: true },
            {
              key: "base_servings",
              label: "Original recipe servings",
              numeric: true,
            },
          ]}
          onSave={async (d) => {
            await request("/api/kitchen/plans", "POST", {
              ...d,
              recipe_id: r.id,
              servings: Number(d.servings),
              base_servings: Number(d.base_servings),
            });
            setPlanning(false);
            task.setError("");
          }}
        />
      ) : null}
      <ErrorText error={task.error} />
    </Page>
  );
}
function RecipeEditor({
  initial,
  onClose,
  onSaved,
}: {
  initial: any;
  onClose: () => void;
  onSaved: () => Promise<void>;
}) {
  const [name, setName] = useState(initial?.name || ""),
    [servings, setServings] = useState(String(initial?.servings || 2)),
    [query, setQuery] = useState(""),
    [providers, setProviders] = useState<SourceOption[]>([]),
    [source, setSource] = useState(""),
    [showSources, setShowSources] = useState(false),
    [found, setFound] = useState<any[]>([]),
    [lines, setLines] = useState<any[]>(
      (initial?.ingredient_lines || []).map((l: any) => ({
        ref: l.product.ref,
        name: l.product.name,
        amount: String(l.amount),
        unit: l.unit,
        preparation: l.preparation,
      })),
    ),
    [instructions, setInstructions] = useState(
      (initial?.instructions || []).join("\n"),
    ),
    [visibility, setVisibility] = useState(initial?.visibility || "personal");
  const task = useTask();
  return (
    <Page
      title="Create a recipe"
      description="Choose verified ingredients, then add your instructions."
    >
      <Button title="Cancel" secondary onPress={onClose} />
      <Field label="Recipe title" value={name} onChangeText={setName} />
      <Field
        label="Servings"
        value={servings}
        onChangeText={setServings}
        keyboardType="decimal-pad"
      />
      <View style={s.row}>
        <Button
          title="Private"
          secondary={visibility !== "personal"}
          onPress={() => setVisibility("personal")}
        />
        <Button
          title="Household"
          secondary={visibility !== "household"}
          onPress={() => setVisibility("household")}
        />
      </View>
      <Field
        label="Find ingredient in pantry or public catalog"
        value={query}
        onChangeText={setQuery}
      />
      <Button
        title="Search ingredients"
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
      {found.slice(0, 12).map((p, i) => (
        <Card key={p.ref || i}>
          <Text style={s.text}>
            {p.name} · {p.brand || p.source}
          </Text>
          <Button
            title="Add ingredient"
            secondary
            onPress={() => {
              setLines([
                ...lines,
                { ref: p.ref, name: p.name, amount: "1", unit: "each" },
              ]);
              setFound([]);
              setQuery("");
            }}
          />
        </Card>
      ))}
      {lines.map((l, i) => (
        <Card key={i}>
          <Text style={s.h2}>{l.name}</Text>
          <Field
            label="Amount"
            value={l.amount}
            keyboardType="decimal-pad"
            onChangeText={(v) =>
              setLines(lines.map((x, n) => (n === i ? { ...x, amount: v } : x)))
            }
          />
          <Field
            label="Unit (each, g, cup…)"
            value={l.unit}
            onChangeText={(v) =>
              setLines(lines.map((x, n) => (n === i ? { ...x, unit: v } : x)))
            }
          />
          <Button
            title="Remove ingredient"
            secondary
            onPress={() => setLines(lines.filter((_, n) => n !== i))}
          />
        </Card>
      ))}
      <Field
        label="Cooking steps (one per line)"
        value={instructions}
        onChangeText={setInstructions}
        multiline
      />
      <ErrorText error={task.error} />
      <Button
        title="Save recipe"
        disabled={task.busy || !name || !lines.length || !instructions.trim()}
        onPress={() =>
          task.run(async () => {
            await request(
              "/api/kitchen/recipes" + (initial?.id ? "/" + initial.id : ""),
              initial?.id ? "PUT" : "POST",
              {
                ...initial,
                image: initial?.image || "",
                description: initial?.description || "",
                prep_minutes: Number(
                  (initial?.prepTime || "").match(/PT(\d+)M/)?.[1] || 0,
                ),
                cook_minutes: Number(
                  (initial?.cookTime || "").match(/PT(\d+)M/)?.[1] || 0,
                ),
                name,
                servings: Number(servings),
                visibility,
                ingredient_lines: lines.map((l) => ({
                  ...l,
                  amount: Number(l.amount),
                })),
                steps: instructions
                  .split("\n")
                  .filter((x: string) => x.trim())
                  .map((text: string) => ({
                    text,
                    image:
                      initial?.steps?.find((step: any) => step.text === text)
                        ?.image || "",
                  })),
              },
            );
            await onSaved();
          })
        }
      />
    </Page>
  );
}

const searchStyles = StyleSheet.create({
  source: { flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 12 },
  logo: { width: 24, height: 24, resizeMode: "contain" },
});
