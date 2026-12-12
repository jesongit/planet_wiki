import { extractXianyuUrl, getConsignmentPriceRange, getConsignmentQuantityMax, getConsignmentSizeTag, type ConsignmentInput, type ConsignmentItem, type ConsignmentStars } from "../lib/consignment";
import { createMarketItemIcon, el, formatPrice } from "./market-shared";

let nextSizeErrorId = 0;

export function consignmentTitle(item: ConsignmentItem) {
  const title = el("span", "market-consignment-title");
  const icon = createMarketItemIcon(item.icon, item.qualityRank, "market-consignment-icon");
  if (icon) title.append(icon);

  title.append(item.name);
  return title;
}

export function consignmentRangeText(min: number, max: number) {
  return min === max ? formatPrice(min) : `${formatPrice(min)}–${formatPrice(max)}`;
}

function createSlider(label: string, unit: string, itemName: string) {
  const root = el("label", "market-consignment-range");
  const input = el("input", "market-consignment-slider");
  const output = el("output", "market-consignment-value");
  input.type = "range";
  input.step = "1";
  input.setAttribute("aria-label", `${itemName} ${label}`);
  output.setAttribute("aria-live", "off");
  root.append(el("span", undefined, `${label}：`), input);

  function update() {
    const text = `${formatPrice(input.valueAsNumber)} ${unit}`;
    output.textContent = text;
    input.setAttribute("aria-valuetext", text);
  }
  input.addEventListener("input", update);
  return {
    root,
    output,
    get value() { return input.valueAsNumber; },
    setLimits({ min, max }: { min: number; max: number }, selected: number) {
      input.min = String(min);
      input.max = String(max);
      input.valueAsNumber = Math.max(min, Math.min(max, selected));
      root.hidden = min === max;
      update();
    },
  };
}

function createXianyuFields(name: string, previous?: ConsignmentInput) {
  const root = el("div", "market-consignment-xianyu");
  const icon = el("img", "market-xianyu-icon");
  icon.src = "/assets/standalone/xianyu.png";
  icon.alt = "";
  const price = el("input", "market-input");
  price.type = "number";
  price.min = "1";
  price.max = "999";
  price.step = "1";
  price.inputMode = "numeric";
  price.placeholder = "价格";
  price.value = previous?.xianyuPrice == null ? "" : String(previous.xianyuPrice);
  price.setAttribute("aria-label", `${name} 闲鱼价格（1–999 元）`);
  const link = el("input", "market-input");
  link.type = "text";
  link.placeholder = "https://m.tb.cn/h.xxx 或 粘贴咸鱼分享文案";
  link.autocomplete = "off";
  link.spellcheck = false;
  link.value = previous?.xianyuUrl ?? "";
  link.setAttribute("aria-label", `${name} 闲鱼链接或分享文案`);
  const hint = el("p", "market-xianyu-hint");
  hint.setAttribute("aria-live", "polite");
  root.append(icon, price, link, hint);

  function validate(focus = false) {
    const hasPrice = Boolean(price.value) || price.validity.badInput;
    const hasLink = Boolean(link.value.trim());
    const xianyuUrl = hasLink ? extractXianyuUrl(link.value) : null;
    if (xianyuUrl) link.value = xianyuUrl;
    const priceMessage = (hasPrice && !price.validity.valid) ? "闲鱼价格请输入 1–999 的整数"
      : hasLink && !hasPrice ? "请填写闲鱼价格" : "";
    const linkMessage = hasLink && !xianyuUrl ? "没识别到闲鱼链接，请粘贴短链或闲鱼分享文案"
      : hasPrice && !hasLink ? "请填写闲鱼链接" : "";
    hint.textContent = (hasLink && !xianyuUrl ? linkMessage : priceMessage) || linkMessage;
    price.setAttribute("aria-invalid", String(Boolean(priceMessage)));
    link.setAttribute("aria-invalid", String(Boolean(linkMessage)));
    if (hint.textContent) {
      if (focus) (hasLink && !xianyuUrl || !priceMessage ? link : price).focus();
      return null;
    }
    return { xianyuPrice: hasPrice ? price.valueAsNumber : null, xianyuUrl };
  }
  const clearHint = () => {
    hint.textContent = "";
    price.removeAttribute("aria-invalid");
    link.removeAttribute("aria-invalid");
  };
  for (const field of [price, link]) {
    field.addEventListener("input", clearHint);
    field.addEventListener("blur", () => validate());
  }
  return { root, read: () => validate(true) };
}

export function createConsignmentEditor(item: ConsignmentItem, previous: ConsignmentInput | undefined, onRemove?: () => void, includeXianyu = true) {
  const row = el("article", "market-consignment-entry");
  const head = el("div", "market-consignment-entry-head");
  const quantity = createSlider("数量", "个", item.name);
  const price = createSlider("单价", "碎钱", item.name);
  head.append(consignmentTitle(item), quantity.output, price.output);
  if (onRemove) {
    const remove = el("button", "icon-btn", "✕");
    remove.type = "button";
    remove.setAttribute("aria-label", `移除 ${item.name}`);
    remove.addEventListener("click", onRemove);
    remove.classList.add("market-consignment-remove");
    head.append(remove);
  }
  row.append(head);

  let stars: ConsignmentStars | null = previous?.stars ?? item.stars[0] ?? null;
  let shiny = previous?.shiny ?? false;
  const size = el("input", "market-input");
  const sizeTag = el("span", "tag tag-blue market-consignment-size-tag");
  const sizeError = el("p", "market-consignment-size-error");
  sizeError.setAttribute("aria-live", "polite");
  const bounds = item.size;
  if (item.kind === "creature") {
    const details = el("div", "market-consignment-creature");
    if (bounds) {
      const sizeField = el("div", "market-consignment-size");
      size.type = "number";
      size.inputMode = "decimal";
      size.step = "0.01";
      size.min = String(bounds.min);
      size.max = String(bounds.max);
      size.placeholder = `${bounds.min}–${bounds.max} ${bounds.unit}`;
      size.setAttribute("aria-label", `${item.name} 尺寸（${bounds.unit}）`);
      sizeError.id = `market-consignment-size-error-${++nextSizeErrorId}`;
      size.setAttribute("aria-describedby", sizeError.id);
      size.required = true;
      size.value = previous?.size == null ? "" : String(previous.size);
      sizeField.append(size, sizeTag, sizeError);
      details.append(sizeField);
      size.addEventListener("input", () => showSize());
      showSize();
    }
    const traits = el("div", "market-consignment-traits");
    const starGroup = el("div", "creature-stars");
    starGroup.setAttribute("role", "group");
    const starButtons = item.stars.map((rank) => {
      const button = el("button", "entry-icon-btn creature-star");
      button.type = "button";
      button.title = `${rank} 星`;
      button.setAttribute("aria-label", button.title);
      button.addEventListener("click", () => {
        if (rank === stars) return;
        const oldPrice = getConsignmentPriceRange(item.basePrice, stars);
        const selected = price.value === (oldPrice.min + oldPrice.max) / 2 ? undefined : price.value;
        stars = rank;
        showStars();
        setSliders(quantity.value, selected);
      });
      return button;
    });
    function showStars() {
      starGroup.setAttribute("aria-label", `星级 · 当前 ${stars} 星`);
      starButtons.forEach((button, index) => button.setAttribute("aria-pressed", String(item.stars[index] <= (stars ?? 0))));
    }
    starGroup.append(...starButtons);
    showStars();
    traits.append(starGroup);
    if (item.shiny) {
      const button = el("button", "btn-storybook market-consignment-shiny", "焕彩");
      button.type = "button";
      button.setAttribute("aria-pressed", String(shiny));
      button.addEventListener("click", () => {
        shiny = !shiny;
        button.setAttribute("aria-pressed", String(shiny));
      });
      traits.append(button);
    }
    details.append(traits);
    row.append(details);
  }

  function showSize(required = false) {
    if (!bounds) return true;
    const value = size.valueAsNumber;
    let message = "";
    if ((size.value || size.validity.badInput || required) && !size.validity.valid) {
      message = size.validity.valueMissing && !size.validity.badInput ? "请填写尺寸" : size.validity.stepMismatch
        ? "尺寸最多保留两位小数" : `尺寸须在 ${bounds.min}–${bounds.max} ${bounds.unit} 之间`;
    }
    const tag = message ? null : getConsignmentSizeTag(item, value);
    sizeTag.textContent = tag?.toUpperCase() ?? "";
    sizeTag.hidden = !tag;
    if (sizeError.textContent !== message) sizeError.textContent = message;
    size.setAttribute("aria-invalid", String(Boolean(message)));
    return !message;
  }

  function setSliders(count = 1, selectedPrice?: number) {
    quantity.setLimits({ min: 1, max: getConsignmentQuantityMax(item, stars) }, count);
    const limits = getConsignmentPriceRange(item.basePrice, stars);
    price.setLimits(limits, selectedPrice ?? (limits.min + limits.max) / 2);
  }
  setSliders(previous?.quantityMin, previous?.priceMin);
  const ranges = el("div", "market-consignment-ranges");
  ranges.append(quantity.root, price.root);
  row.append(ranges);
  const xianyu = includeXianyu ? createXianyuFields(item.name, previous) : undefined;
  if (xianyu) row.append(xianyu.root);

  return {
    row,
    read() {
      if (!showSize(true)) {
        size.focus();
        return null;
      }
      const xianyuFields = xianyu?.read();
      if (xianyuFields === null) return null;
      return {
        ...xianyuFields,
        itemId: item.id,
        quantityMin: quantity.value,
        quantityMax: quantity.value,
        priceMin: price.value,
        priceMax: price.value,
        stars,
        size: size.value === "" ? null : size.valueAsNumber,
        shiny,
      };
    },
  };
}
