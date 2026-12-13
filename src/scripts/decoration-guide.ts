import type { DesignItem } from "@/lib/decoration";
import { designAcquisitionList, designMaterialList } from "@/lib/decoration-materials";
import { asset } from "@/lib/asset-url";
import { createCombobox } from "./market-shared";
import { searchQuery } from "./search-query";

const guide = document.querySelector<HTMLElement>("[data-decoration-guide]");
if (guide) {
  const { items, candidates } = JSON.parse(guide.querySelector("[data-design-data]")!.textContent!) as {
    items: Record<number, DesignItem>;
    candidates: Record<string, number[]>;
  };
  const search = guide.querySelector<HTMLInputElement>("[data-design-search]")!;
  const categories = [...guide.querySelectorAll<HTMLInputElement>("[name=design-kind]")];
  const plans = [...guide.querySelectorAll<HTMLElement>("[data-design-kind]")];
  const empty = guide.querySelector<HTMLTableRowElement>("[data-design-empty]")!;
  const homeHeading = guide.querySelector<HTMLElement>("[data-home-heading]")!;
  const habitatHeading = guide.querySelector<HTMLElement>("[data-habitat-heading]")!;
  const initialized = new WeakSet<HTMLElement>();
  const priceFormat = new Intl.NumberFormat("zh-CN");
  let submittedQuery = "";

  function initializeChoices(plan: HTMLElement) {
    if (initialized.has(plan)) return;
    initialized.add(plan);
    const themes = plan.dataset.designTheme?.split("、") ?? [];
    const rows = plan.querySelectorAll<HTMLElement>("[data-design-row]");
    const totals = plan.querySelectorAll<HTMLOutputElement>("[data-design-material-total]");
    function updateMaterials() {
      const selections = Array.from(rows, ({ dataset }) => ({
        item: items[Number(dataset.designItem)], qty: Number(dataset.qty), required: dataset.required !== undefined,
      }));
      for (const total of totals) {
        const included = total.hasAttribute("data-required-only") ? selections.filter(({ required }) => required) : selections;
        const materials = designMaterialList(included);
        const acquisitions = designAcquisitionList(included);
        if (materials.length === 0 && acquisitions.length === 0) {
          total.textContent = "—";
          continue;
        }
        const materialEntries = materials.map(({ name, icon, qty }) => {
          const entry = document.createElement("span");
          entry.className = "design-material-entry";
          const src = asset(icon);
          if (src) {
            const image = document.createElement("img");
            image.src = src;
            image.alt = "";
            entry.append(image);
          }
          entry.append(`${name} ×${qty}`);
          return entry;
        });
        const acquisitionEntries = acquisitions.map(({ name, qty, source, recipeHref }) => {
          const entry = document.createElement("span");
          entry.className = "design-acquisition-entry";
          if (recipeHref) {
            const link = document.createElement("a");
            link.href = recipeHref;
            link.textContent = "查看菜谱";
            entry.append(`${name} · ${source} ×${qty} · `, link);
          } else entry.textContent = `${name} ×${qty} · ${source}`;
          return entry;
        });
        total.replaceChildren(...materialEntries, ...acquisitionEntries);
      }
    }
    for (const slot of plan.querySelectorAll<HTMLElement>("[data-design-select]")) {
      const row = slot.closest<HTMLElement>("[data-design-row]")!;
      const label = slot.dataset.choiceLabel!;
      const placeholder = slot.dataset.choicePlaceholder!;
      const tooltip = (name: string) => [name, slot.dataset.designNote].filter(Boolean).join(" · ");
      const clear = document.createElement("button");
      clear.type = "button";
      clear.className = "design-expand design-clear";
      clear.textContent = "×";
      clear.setAttribute("aria-label", `清除选择 · ${label}`);
      clear.hidden = true;
      const options = candidates[slot.dataset.designSelect!];
      const matchesById = new Map(options.map((id) => [id, themes.filter((theme) => items[id].themeTags?.includes(theme))]));
      const sortedOptions = [...options].sort((a, b) => matchesById.get(b)!.length - matchesById.get(a)!.length
        || (items[a].shopPrice ?? Number.MAX_VALUE) - (items[b].shopPrice ?? Number.MAX_VALUE));
      const icon = row.querySelector<HTMLImageElement>("[data-design-category-icon] img");
      const categoryIcon = icon?.getAttribute("src");
      function showSelection(id?: number) {
        if (row.dataset.designItem === id?.toString()) return;
        const item = id === undefined ? undefined : items[id];
        const itemIcon = asset(item?.icon);
        if (icon && categoryIcon) {
          icon.src = itemIcon || categoryIcon;
          icon.parentElement?.toggleAttribute("data-item-icon", Boolean(itemIcon));
        }
        if (id === undefined) delete row.dataset.designItem;
        else row.dataset.designItem = String(id);
        combo.input.title = tooltip(item?.name ?? placeholder);
        clear.hidden = id === undefined;
        updateMaterials();
      }
      const combo = createCombobox({
        label, placeholder, loadMore: true, minPopupWidth: 310,
        items: sortedOptions.map((id) => ({ value: id, label: items[id].name, icon: items[id].icon })),
        renderOptionDetail: ({ value: id }) => {
          const { shopPrice } = items[id];
          if (!themes.length && shopPrice === undefined) return null;
          const detail = document.createElement("span");
          detail.className = "design-option-detail";
          if (themes.length) {
            const matched = matchesById.get(id)!;
            const status = document.createElement("span");
            const [text, tone] = matched.length === themes.length ? ["完全符合要求", "green"]
              : matched.length ? ["部分符合要求", "gold"] : ["不符合要求", "gray"];
            status.className = `tag tag-xs tag-${tone}`;
            status.textContent = text;
            status.title = matched.length ? `符合 ${matched.join("、")}` : `主题要求 ${themes.join("、")}`;
            detail.append(status);
          }
          if (shopPrice !== undefined) {
            const price = document.createElement("span");
            price.className = "design-option-price";
            price.textContent = `${priceFormat.format(shopPrice)} 碎钱`;
            price.title = "格连商店参考价";
            detail.append(price);
          }
          return detail;
        },
        onSelect: showSelection,
      });
      combo.input.addEventListener("focus", () => combo.input.select());
      const expand = document.createElement("button");
      expand.type = "button";
      expand.className = "design-expand";
      expand.textContent = "▾";
      expand.setAttribute("aria-label", `展开选项 · ${label}`);
      expand.addEventListener("click", () => {
        combo.input.focus();
        combo.open();
      });
      clear.addEventListener("click", () => {
        combo.set(undefined);
        showSelection();
        combo.input.focus();
      });
      combo.input.title = tooltip(placeholder);
      slot.replaceChildren(combo.root, clear, expand);
    }
  }

  function filterPlans() {
    const kind = categories.find(({ checked }) => checked)?.value;
    const isHabitat = kind === "habitat";
    homeHeading.hidden = isHabitat;
    habitatHeading.hidden = !isHabitat;
    const { matches } = searchQuery(submittedQuery);
    let count = 0;
    for (const plan of plans) {
      const { designKind, designName, designNeighbor, designType = "" } = plan.dataset;
      const visible = designKind === kind && matches(`${designName} ${designNeighbor} ${designType}`);
      plan.hidden = !visible;
      if (visible) {
        initializeChoices(plan);
        count++;
      }
    }
    empty.hidden = count > 0;
  }

  categories.forEach((category) => category.addEventListener("change", filterPlans));
  search.form?.addEventListener("submit", (event) => {
    event.preventDefault();
    submittedQuery = search.value;
    filterPlans();
  });
  filterPlans();
}
