document.querySelector("form").onsubmit = async event => {
  event.preventDefault();
  const field = document.querySelector("input");
  const apiKey = field.value.trim();
  await chrome.storage.local.set({apiKey});
  field.value = "";
  document.querySelector('[role="status"]').textContent =
    (apiKey ? "Saved." : "Removed.") + " Reopen the popup.";
};
