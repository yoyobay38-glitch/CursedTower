# The Cursed Tower · аудиоматериалы

Новые аудиофайлы распространяются по [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/). Эта лицензия разрешает коммерческое использование и обработку. Записи перекодированы для игры, короткие эффекты выровнены по уровню, у блока и парирования укорочена пауза перед контактом.

| Файлы в `assets/audio/` | Источник и авторство |
| --- | --- |
| `block-*`, `parry-*`, `hurt-*`, `heavy-*`, `power-*` | [Лицензия и происхождение банка Souls](https://github.com/berkencami/souls-like-boss-fight/blob/HEAD/Assets/4_Audio/SFX/Souls/License.txt). Обработка berkencami. В исходниках использованы [Weapon Impacts](https://opengameart.org/node/146863) и [Weapon Textures](https://opengameart.org/node/146862) Бена Ящака и Брайана Нельсона, а также Kenney Impact Sounds. |
| `swing-1` | `Sword.ogg` из [набора User с лицензией CC0](https://github.com/berkencami/souls-like-boss-fight/blob/HEAD/Assets/4_Audio/SFX/User/License.txt), запись Freesound. В зеркале имя автора исходной записи отсутствует. |
| `cloth-*`, `draw-*`, `gear-*`, `slice-*` | [Kenney RPG Audio](https://kenney.nl/assets/rpg-audio), [лицензия копии банка](https://github.com/Boyquotes/kenney-rpg-audio-for-godot/blob/HEAD/LICENSE). Скольжение металла используется для обнажения клинка и возврата в ножны с разной скоростью воспроизведения. |
| `foot-*`, `break-*`, `bone-*`, `armor-*` | [Kenney Impact Sounds](https://kenney.nl/assets/impact-sounds), [лицензия копии банка](https://github.com/Boyquotes/kenney-impact-sounds-for-godot/blob/HEAD/LICENSE). Для костей используются записи ударов по сухой древесине. Для крушения брони используются записи тяжёлых ударов по металлу. |
| `breath-*` | Записи дыхания spookymodem из [Goblins](https://github.com/FreeLikeGNU/goblins#readme). |
| `fire-1` | [Fireplace](https://freesound.org/s/342104/) · jan.bockelson. |
| `cave-1` | [Wind in Trees](https://freesound.org/s/454358/) · kyles. Низкочастотный слой гула. |
| `drip-1` | [Dripping Cave](https://freesound.org/s/337617/) · borralbi. |

Записи огня, ветра и капель получены из [Roomtone](https://github.com/drilonjaha/roomtone/blob/HEAD/Sources/RoomtoneKit/Resources/sounds.json), где указаны исходные записи и их лицензии. Пространственная обработка и реверберация применяются в реальном времени к этим записям.

## Первый этаж браузерной 3D-версии

`assets/audio/dungeon-sword-swing.mp3` и `assets/audio/dungeon-sword-block.mp3` — перекодированные копии унаследованных `sword_swing.wav` и `sword_block.wav`. Применяются исходные сведения об авторстве этих записей. Звуки капель, огня, цепей, взаимодействий и крысы в `cursedtower.html` синтезируются Web Audio.
