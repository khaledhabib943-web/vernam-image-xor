const API = "https://vernam-image-xor.vercel.app";
const $ = (id) => document.getElementById(id);

async function post(path, fields) {
  const body = new FormData();
  for (const [name, file] of Object.entries(fields)) {
    if (file) body.append(name, file);
  }

  let response;
  try {
    response = await fetch(API + path, { method: "POST", body });
  } catch {
    throw new Error(`Cannot reach the server at ${API}. Start the backend and try again.`);
  }

  const data = await response.json().catch(() => null);
  if (!response.ok) {
    // FastAPI sends a string for HTTPException and a list for validation errors
    const detail = data?.detail;
    const text = Array.isArray(detail) ? detail.map((d) => d.msg).join(", ") : detail;
    throw new Error(text || `Request failed with status ${response.status}.`);
  }
  return data;
}

function setMessage(form, text, isError = false) {
  const el = form.querySelector(".message");
  el.textContent = text;
  el.classList.toggle("error", isError);
}

function showImage(imgId, linkId, src) {
  const img = $(imgId);
  img.hidden = !src;
  img.nextElementSibling.hidden = Boolean(src);
  const link = $(linkId);
  if (link) link.hidden = !src;
  if (src) {
    img.src = src;
    if (link) link.href = src;
  } else {
    img.removeAttribute("src");
  }
}

function onSubmit(formId, busyText, handler) {
  const form = $(formId);
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    const button = form.querySelector("[type=submit]");
    button.disabled = true;
    setMessage(form, busyText);
    try {
      setMessage(form, await handler());
    } catch (error) {
      setMessage(form, error.message, true);
    } finally {
      button.disabled = false;
    }
  });
}

function requireFile(id, label) {
  const file = $(id).files[0];
  if (!file) throw new Error(`Choose ${label} first.`);
  return file;
}

/* File inputs and drag-and-drop */

function describeFile(input) {
  const drop = input.closest(".drop");
  const name = drop.querySelector(".file-name");
  name.dataset.empty ??= name.textContent;
  const file = input.files[0];
  name.textContent = file ? file.name : name.dataset.empty;
  drop.classList.toggle("filled", Boolean(file));
}

function setFile(input, file) {
  const transfer = new DataTransfer();
  if (file) transfer.items.add(file);
  input.files = transfer.files;
  input.dispatchEvent(new Event("change"));
}

document.querySelectorAll(".drop").forEach((drop) => {
  const input = drop.querySelector("input");
  input.addEventListener("change", () => describeFile(input));
  drop.addEventListener("dragover", (e) => {
    e.preventDefault();
    drop.classList.add("over");
  });
  drop.addEventListener("dragleave", () => drop.classList.remove("over"));
  drop.addEventListener("drop", (e) => {
    e.preventDefault();
    drop.classList.remove("over");
    if (e.dataTransfer.files[0]) setFile(input, e.dataTransfer.files[0]);
  });
});

// A file dropped outside a zone should not navigate away from the lab
["dragover", "drop"].forEach((type) => window.addEventListener(type, (e) => e.preventDefault()));

/* Tabs */

const tabs = [...document.querySelectorAll("[role=tab]")];
function selectTab(selected) {
  for (const tab of tabs) {
    const active = tab === selected;
    tab.setAttribute("aria-selected", active);
    tab.tabIndex = active ? 0 : -1;
    $(tab.getAttribute("aria-controls")).hidden = !active;
  }
}
tabs.forEach((tab, i) => {
  tab.addEventListener("click", () => selectTab(tab));
  tab.addEventListener("keydown", (e) => {
    const step = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
    if (!step) return;
    const next = tabs[(i + step + tabs.length) % tabs.length];
    selectTab(next);
    next.focus();
  });
});
selectTab(tabs[0]);

/* Health indicator */

async function checkHealth() {
  let online = false;
  try {
    const res = await fetch(`${API}/api/health`, { signal: AbortSignal.timeout(3000) });
    online = res.ok && (await res.json()).status === "ok";
  } catch {
    online = false;
  }
  $("health").className = `health ${online ? "online" : "offline"}`;
  const text = online ? "Server connected" : "Server unreachable at 127.0.0.1:8000";
  if ($("healthText").textContent !== text) $("healthText").textContent = text;
}
checkHealth();
setInterval(checkHealth, 5000);

/* Encrypt */

function renderTrace(trace) {
  const cell = (bin, dec) => `<td><span class="bits">${bin}</span><span class="dec">${dec}</span></td>`;
  const names = { R: "Red", G: "Green", B: "Blue" };
  $("traceBody").innerHTML = Object.entries(names)
    .map(([ch, name]) => {
      const t = trace[ch];
      return `<tr class="${ch}"><th scope="row">${name}</th>` +
        cell(t.plain_bin, t.plain_dec) +
        cell(t.key_bin, t.key_dec) +
        cell(t.cipher_bin, t.cipher_dec) +
        "</tr>";
    })
    .join("");
  $("inspector").hidden = false;
}

function clearEncryptResults() {
  showImage("keyImg", "keyDl", null);
  showImage("cipherImg", "cipherDl", null);
  $("inspector").hidden = true;
}

let previewUrl;
$("plainFile").addEventListener("change", () => {
  const file = $("plainFile").files[0];
  if (previewUrl) URL.revokeObjectURL(previewUrl);
  previewUrl = file ? URL.createObjectURL(file) : null;
  showImage("plainImg", null, previewUrl);
  clearEncryptResults();
});
$("reuseKeyFile").addEventListener("change", clearEncryptResults);
$("clearKey").addEventListener("click", () => setFile($("reuseKeyFile"), null));

onSubmit("encryptForm", "Encrypting", async () => {
  const image = requireFile("plainFile", "an image to encrypt");
  const keyFile = $("reuseKeyFile").files[0];
  clearEncryptResults();
  const data = await post("/api/encrypt", { image, key_image: keyFile });

  showImage("keyImg", "keyDl", data.key_b64);
  showImage("cipherImg", "cipherDl", data.encrypted_b64);
  renderTrace(data.pixel_trace);

  const { width, height } = data.dimensions;
  return `Encrypted at ${width} × ${height} pixels with ${keyFile ? "your key" : "a new random key"}. ` +
    "Download both files to decrypt later.";
});

/* Decrypt */

["encFile", "decKeyFile"].forEach((id) =>
  $(id).addEventListener("change", () => {
    showImage("decImg", "decDl", null);
    $("decDims").textContent = "Restored image";
  })
);

onSubmit("decryptForm", "Decrypting", async () => {
  const encrypted_image = requireFile("encFile", "the encrypted image");
  const key_image = requireFile("decKeyFile", "the key image");
  showImage("decImg", "decDl", null);
  const data = await post("/api/decrypt", { encrypted_image, key_image });

  showImage("decImg", "decDl", data.decrypted_b64);
  const { width, height } = data.dimensions;
  $("decDims").textContent = `Restored image, ${width} × ${height}`;
  return "Decrypted.";
});

/* Two-time pad attack */

// Redraw photo 2 to cover photo 1's size. A key reused from photo 1 must be at
// least that large, or the backend crops the result to the smaller of the two.
async function fitTo(file, width, height) {
  const bitmap = await createImageBitmap(file);
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#fff"; // transparent areas become white
  ctx.fillRect(0, 0, width, height);
  const scale = Math.max(width / bitmap.width, height / bitmap.height);
  const w = bitmap.width * scale;
  const h = bitmap.height * scale;
  ctx.drawImage(bitmap, (width - w) / 2, (height - h) / 2, w, h);
  const blob = await new Promise((resolve) => canvas.toBlob(resolve, "image/png"));
  return new File([blob], "photo2.png", { type: "image/png" });
}

async function toFile(dataUrl, name) {
  const blob = await (await fetch(dataUrl)).blob();
  return new File([blob], name, { type: "image/png" });
}

["photo1", "photo2"].forEach((id) =>
  $(id).addEventListener("change", () => ($("pairLinks").hidden = true))
);

onSubmit("pairForm", "Encrypting both photos", async () => {
  const photo1 = requireFile("photo1", "photo 1");
  const photo2 = requireFile("photo2", "photo 2");
  $("pairLinks").hidden = true;

  const first = await post("/api/encrypt", { image: photo1 });
  const key = await toFile(first.key_b64, "shared_key.png");
  const { width, height } = first.dimensions;
  const fitted = await fitTo(photo2, width, height).catch(() => {
    throw new Error("This browser cannot read photo 2. Use a PNG or JPEG.");
  });
  const second = await post("/api/encrypt", { image: fitted, key_image: key });

  $("pair1Dl").href = first.encrypted_b64;
  $("pair2Dl").href = second.encrypted_b64;
  $("pairKeyDl").href = first.key_b64;
  $("pairLinks").hidden = false;

  setFile($("cipher1"), await toFile(first.encrypted_b64, "cipher_1.png"));
  setFile($("cipher2"), await toFile(second.encrypted_b64, "cipher_2.png"));
  return "Both ciphertexts are loaded below. Run the attack.";
});

function clearLeak() {
  showImage("leakImg", "leakDl", null);
  $("leakDims").innerHTML = "Leaked <var>P</var>₁ ⊕ <var>P</var>₂";
}
["cipher1", "cipher2"].forEach((id) => $(id).addEventListener("change", clearLeak));

onSubmit("attackForm", "Running the attack", async () => {
  const cipher_1 = requireFile("cipher1", "ciphertext 1");
  const cipher_2 = requireFile("cipher2", "ciphertext 2");
  clearLeak();
  const data = await post("/api/crack-reuse", { cipher_1, cipher_2 });

  showImage("leakImg", "leakDl", data.leaked_b64);
  const { width, height } = data.dimensions;
  $("leakDims").textContent = `Leaked overlap, ${width} × ${height}`;
  return "No key was needed to produce this image.";
});
