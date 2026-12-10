# Мёртвый стражник · Build 174

В Windows распакуйте сборку и запустите `START.bat`. Нужен установленный Python 3. Файл поднимет сервер на свободном локальном порту и откроет просмотрщик в браузере. Пока окно сервера открыто, стенд доступен.

На Linux или macOS запустите `python3 -m http.server 8771` в каталоге игры и перейдите на [стенд](http://localhost:8771/skeleton-viewer.html) или [игровую страницу](http://localhost:8771/cursedtower.html).

На стенде выберите **Clay Render** для серой модели без текстур. В списке крупных планов доступны череп, нагрудник, наплечники, кисти и стопы. Доспехи можно отключать группой или по одной пластине. Рядом с моделью можно открыть локальный файл референса. Ползунок времени, кнопки кадров и замедление используют игровые позы.

Собранная модель и материалы находятся в `assets/models/dead-guard.glb`. Чтобы повторить экспорт в Blender 4.x, выполните `blender -b -t 2 --python tools/build-guard-model.py -- assets/models/dead-guard.glb`.

Анатомические ориентиры взяты из иллюстраций OpenStax Anatomy and Physiology 2e. Они использованы для моделирования, сами иллюстрации в игровую сборку не включены. [Череп спереди](https://raw.githubusercontent.com/openstax/osbooks-anatomy-physiology/main/media/704_Skull-01.jpg) · [Череп сбоку](https://raw.githubusercontent.com/openstax/osbooks-anatomy-physiology/main/media/705_Lateral_View_of_Skull-01.jpg) · [Кисть и запястье](https://raw.githubusercontent.com/openstax/osbooks-anatomy-physiology/main/media/806_Hand_and_Wrist.jpg) · [Кости стопы](https://raw.githubusercontent.com/openstax/osbooks-anatomy-physiology/main/media/812_Bones_of_the_Foot.jpg)
