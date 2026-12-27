# Свой CSS для чата

Поле «Чат → Свой CSS» применяется поверх выбранной темы. Если нейросеть пишет стиль, отдайте ей этот файл целиком и опишите, что хотите.

## Разметка одного сообщения
```html
<div id="chat">
  <div class="msg viewer tone0">
    <div class="identity"><div class="name"><span class="display-name">Ник</span></div></div>
    <div class="text">Текст и смайлы (img)</div>
    <span class="role-mark"><svg/></span>
  </div>
</div>
```
- Роль на `.msg`: `broadcaster`, `moderator`, `vip`, `subscriber`, `viewer`. У стримера есть ещё два `svg.wing` (`.l`, `.r`).
- `tone0`…`tone4` закреплены за ником: для разных оттенков.
- `.msg.out` — сообщение исчезает.
- Переменные: `--size` (шрифт), `--ivory` (текст), `--bg`, `--accent` (темы «Простой» и «Готика»). Цвет роли в темах Silver Palace: `--role`.

## Правила
- Только CSS, без HTML и JavaScript.
- Переменные из настроек задаются на `html`; чтобы переопределить их, пишите на `#chat`.
- Фон страницы оставляйте прозрачным.
- Картинки: путь от `chat.html`, например `url("data/icons/frame.png")`.

## Примеры
```css
.moderator .name { color: #7ee0c8; }
.role-mark { display: none; }
#chat { gap: 8px; --size: 22px; }
.msg { animation: none; }
```
