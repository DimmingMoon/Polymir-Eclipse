# Polymir Zen

Снимки Windows-сборки из проверки --smoke с временным профилем.

[Zen Dark](dark.png) · [Zen Light](light.png) · [Zen Sakura](sakura.png)

Темы переключаются в разделе «Настройки» → «Оформление» → «Палитра». Личный фон имеет приоритет. Чтобы вернуться к пейзажу, сбросьте фото в этом же разделе. Анимация учитывает настройки движения системы.

Локальные подсказки работают без сети. При включении «Подсказки Google» фразы из букв, цифр, пробелов и дефисов от двух символов передаются Google после паузы при вводе независимо от выбранной системы поиска. В приватных вкладках эта опция не действует.

## Генерация фонов

Встроенный Imagegen, редактирование трёх соответствующих макетов. Файлы [dark](../../app/ui/zen-dark.png), [light](../../app/ui/zen-light.png), [sakura](../../app/ui/zen-sakura.png). Общий запрос с подстановкой для каждой темы

> Extract ONLY the full bleed Japanese painted landscape wallpaper from this screenshot, landscape 16:9. Completely remove all interface, logo, icons, sidebar, top bars, text, clock, buttons and search. Seamlessly fill in background. Preserve same artwork colors, fine paper texture, details and composition, {subject} on far right, empty quiet central sky for future overlay, misty hills below and lake at bottom 15%. Pure artwork edge to edge, absolutely no typography or UI.

- Dark — red moon
- Light — orange sun and cranes
- Sakura — sun and pagoda and cherry blossoms
