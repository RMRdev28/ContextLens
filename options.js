const keyInput = document.getElementById("apiKey");
const saveBtn = document.getElementById("save");
const status = document.getElementById("status");

// Load saved key
chrome.storage.sync.get(["groqApiKey"], result => {
  if (result.groqApiKey) {
    keyInput.value = result.groqApiKey;
  }
});

saveBtn.addEventListener("click", () => {
  const key = keyInput.value.trim();
  if (!key) {
    status.textContent = "Please enter an API key.";
    status.style.color = "#f38ba8";
    return;
  }
  if (!key.startsWith("gsk_")) {
    status.textContent = "Groq keys start with gsk_ — check your key.";
    status.style.color = "#f38ba8";
    return;
  }
  chrome.storage.sync.set({ groqApiKey: key }, () => {
    status.textContent = "Saved!";
    status.style.color = "#a6e3a1";
    setTimeout(() => { status.textContent = ""; }, 2000);
  });
});
