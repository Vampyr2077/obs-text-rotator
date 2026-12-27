"use strict";

let previewGoal;
let readProfileGoal;
{
  const amount = document.getElementById("goalAmount");
  const slider = document.getElementById("barPercent");
  const sample = document.getElementById("barSample");
  const status = document.getElementById("goalStatus");
  const fileInput = document.getElementById("goalFile");

  function update() {
    if (!amount.validity.valid) return;
    sample.value = "goal";
    slider.value = amount.valueAsNumber / previewGoal.goal_amount * 100;
    if (!$("bar").hidden) refreshBar(true);
  }

  function reset() {
    amount.value = previewGoal.raised_amount;
    update();
  }

  let request = 0;
  function showGoal(goal, name) {
    request++;
    previewGoal = goal;
    sample.querySelector('[value="goal"]').hidden = false;
    document.getElementById("goalCurrency").textContent = goal.currency;
    document.getElementById("goalControls").hidden = false;
    status.textContent = name + " · Цель — " + goal.goal_amount.toLocaleString("ru-RU") + " " + goal.currency;
    reset();
  }
  async function read(source) {
    const current = ++request;
    try {
      const goal = source instanceof File ? await loadGoal(source) : await loadProfileGoal(source);
      if (current !== request) return;
      showGoal(goal, goal.title);
    } catch {
      if (current !== request) return;
      status.textContent = "Выберите этот файл вручную для предпросмотра.";
    }
  }

  amount.oninput = update;
  document.getElementById("goalReset").onclick = reset;
  fileInput.onchange = event => {
    const file = event.target.files[0];
    fileInput.value = "";
    if (file) read(file);
  };
  readProfileGoal = profile => {
    previewGoal = null;
    sample.querySelector('[value="goal"]').hidden = true;
    sample.value = "short";
    slider.value = 62;
    document.getElementById("goalControls").hidden = true;
    status.textContent = "Загружаю " + profile.file + "…";
    if (!$("bar").hidden) refreshBar(true);
    read(profile);
  };
}
