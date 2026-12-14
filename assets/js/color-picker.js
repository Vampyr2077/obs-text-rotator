const COLOR_PRESETS = ["#ffffff", "#000000", "#f5e8d0", "#d8b982", "#ffd166", "#ff9f1c", "#ff4d6d", "#b388ff", "#7654c8", "#4cc9f0", "#06d6a0", "#9aa0a6"];
function hexToHsl(hex) {
  const r = parseInt(hex.slice(1, 3), 16) / 255, g = parseInt(hex.slice(3, 5), 16) / 255, b = parseInt(hex.slice(5, 7), 16) / 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min, l = (max + min) / 2;
  let h = 0, sat = 0;
  if (d) {
    sat = d / (1 - Math.abs(2 * l - 1));
    h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
    h = (h * 60 + 360) % 360;
  }
  return [h, sat * 100, l * 100];
}
function hslToHex(h, sat, l) {
  sat /= 100; l /= 100;
  const k = n => (n + h / 30) % 12, a = sat * Math.min(l, 1 - l);
  const f = n => Math.round(255 * (l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)))));
  return "#" + [f(0), f(8), f(4)].map(v => v.toString(16).padStart(2, "0")).join("");
}
const colorPopup = document.getElementById("colorPopup");
const plane = colorPopup.querySelector(".color-plane");
const hexField = document.getElementById("colorHex");
const sliders = colorPopup.querySelectorAll('input[type="range"]:not([data-key])');
const opacityRow = document.getElementById("opacityRow");
const opacityInput = opacityRow.querySelector("input");
let colorInput;
let colorTrigger;
let hsl;
let planeSaturation;

function placeColorPopup() {
  if (!colorPopup.matches(":popover-open")) return;
  const rect = colorTrigger.getBoundingClientRect();
  const gap = 8;
  const { offsetWidth: width, offsetHeight: height } = colorPopup;
  const maxLeft = document.documentElement.clientWidth - width - gap;
  const maxTop = window.innerHeight - height - gap;
  let left = rect.left;
  let top = rect.bottom + gap;
  if (top > maxTop) {
    if (rect.top >= height + 2 * gap) top = rect.top - height - gap;
    else {
      top = rect.top + (rect.height - height) / 2;
      if (rect.left >= width + 2 * gap) left = rect.left - width - gap;
      else if (rect.right + gap <= maxLeft) left = rect.right + gap;
    }
  }
  colorPopup.style.left = Math.max(gap, Math.min(left, maxLeft)) + "px";
  colorPopup.style.top = Math.max(gap, Math.min(top, maxTop)) + "px";
}

function renderColor() {
  const [hue, saturation, lightness] = hsl;
  // The square uses HSV coordinates. Keep the horizontal position at black.
  const value = lightness + saturation / 100 * Math.min(lightness, 100 - lightness);
  if (value > 0) planeSaturation = 2 * (1 - lightness / value);
  plane.style.backgroundColor = "hsl(" + hue + " 100% 50%)";
  plane.firstElementChild.style.left = planeSaturation * 100 + "%";
  plane.firstElementChild.style.top = 100 - value + "%";
  hexField.value = colorInput.value;
  hexField.setAttribute("aria-invalid", "false");
  colorTrigger.textContent = colorInput.value;
  colorTrigger.style.setProperty("--swatch", colorInput.value);
  sliders.forEach((range, index) => {
    range.value = Math.round(hsl[index]);
    range.nextElementSibling.value = range.value + (index === 0 ? "°" : "%");
  });
  sliders[1].style.background = "linear-gradient(to right, hsl(" + hue + " 0% 50%), hsl(" + hue + " 100% 50%))";
  sliders[2].style.background = "linear-gradient(to right, black, hsl(" + hue + " " + saturation + "% 50%), white)";
  opacityInput.nextElementSibling.value = opacityInput.value + "%";
}

function applyColor(hex) {
  colorInput.value = hex;
  renderColor();
  colorInput.dispatchEvent(new Event("input", { bubbles: true }));
}

function selectHex(hex) {
  const next = hexToHsl(hex);
  if (!next[1]) next[0] = hsl[0];
  hsl = next;
  applyColor(hex);
}

function pickPoint(event) {
  const rect = plane.getBoundingClientRect();
  const clamp = value => Math.max(0, Math.min(1, value));
  planeSaturation = clamp((event.clientX - rect.left) / rect.width);
  const value = 1 - clamp((event.clientY - rect.top) / rect.height);
  const lightness = value * (1 - planeSaturation / 2);
  const scale = Math.min(lightness, 1 - lightness);
  hsl[1] = scale ? 100 * (value - lightness) / scale : 0;
  hsl[2] = lightness * 100;
  applyColor(hslToHex(...hsl));
}

plane.onpointerdown = event => {
  if (event.button !== 0 || !event.isPrimary) return;
  plane.setPointerCapture(event.pointerId);
  pickPoint(event);
};
plane.onpointermove = event => {
  if (plane.hasPointerCapture(event.pointerId)) pickPoint(event);
};
sliders.forEach((range, index) => {
  range.oninput = () => {
    hsl[index] = range.valueAsNumber;
    applyColor(hslToHex(...hsl));
  };
});
opacityInput.oninput = () => { opacityInput.nextElementSibling.value = opacityInput.value + "%"; };
hexField.oninput = () => {
  const hex = hexField.value.trim().replace(/^#?/, "#");
  if (/^#[0-9a-f]{6}$/i.test(hex)) selectHex(hex);
  else hexField.setAttribute("aria-invalid", "true");
};
hexField.onblur = () => {
  hexField.value = colorInput.value;
  hexField.setAttribute("aria-invalid", "false");
};
for (const color of COLOR_PRESETS) {
  const button = document.createElement("button");
  button.type = "button";
  button.style.backgroundColor = color;
  button.setAttribute("aria-label", color);
  button.title = color;
  button.onclick = () => selectHex(color);
  colorPopup.querySelector(".color-presets").append(button);
}

function refreshAllColors() {
  colorPopup.hidePopover();
  for (const input of document.querySelectorAll('.editor input[type="color"]')) {
    if (!input.hidden) {
      input.hidden = true;
      const button = document.createElement("button");
      button.type = "button";
      button.className = "color-swatch";
      button.popoverTargetElement = colorPopup;
      button.setAttribute("aria-label", input.getAttribute("aria-label"));
      button.setAttribute("aria-haspopup", "dialog");
      button.onclick = event => {
        if (colorPopup.matches(":popover-open") && colorTrigger === button) return;
        event.preventDefault();
        colorInput = input;
        colorTrigger = button;
        hsl = hexToHsl(input.value);
        planeSaturation = 0;
        document.getElementById("colorName").textContent = input.getAttribute("aria-label");
        opacityRow.hidden = !input.closest("[data-background]");
        renderColor();
        colorPopup.showPopover({ source: button });
        placeColorPopup();
      };
      input.after(button);
    }
    input.nextElementSibling.style.setProperty("--swatch", input.value);
    input.nextElementSibling.textContent = input.value;
  }
}
window.addEventListener("resize", placeColorPopup);
document.querySelector(".editor-scroll").addEventListener("scroll", placeColorPopup);
