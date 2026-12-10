#!/usr/bin/env python3
"""Bootstrap the local Guardian Lab from the owner's source files."""
import os
from pathlib import Path
import subprocess
import sys
import venv


PROJECT = Path(__file__).resolve().parents[1]
MODEL_NAME = 'SkeletonGuardian.glb'
CLIPS_NAME = 'SkeletonGuardian-Combat-Animations.zip'
NATIVE_NAMES = (
    'SkeletonGuardian-Native-Prefab (1).zip',
    'SkeletonGuardian-Native-Prefab.zip',
    'SkeletonGuardian-Unity-1.0.1.zip',
)


def find_sources():
    model, clips = (PROJECT / name for name in (MODEL_NAME, CLIPS_NAME))
    native = next((PROJECT / name for name in NATIVE_NAMES if (PROJECT / name).is_file()), None)
    missing = [path.name for path in (model, clips) if not path.is_file()]
    if native is None:
        missing.append(NATIVE_NAMES[0] + ' или ' + NATIVE_NAMES[1])
    if missing:
        detail = '\n'.join('  - ' + name for name in missing)
        raise FileNotFoundError(f'Положите недостающие файлы рядом с START-GUARDIAN-LAB.bat.\nПапка {PROJECT}\n{detail}')
    return model, clips, native


def local_python():
    # Keep packages inside this copy of the stand.
    directory = PROJECT / '.guardian-local' / 'python'
    executable = directory / ('Scripts/python.exe' if os.name == 'nt' else 'bin/python')
    if not executable.is_file():
        print('Создаю локальное окружение Python…', flush=True)
        venv.EnvBuilder(with_pip=True).create(directory)
    imports = subprocess.run([executable, '-I', '-c', 'import numpy, PIL, yaml'],
                             stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    if imports.returncode:
        print('Устанавливаю зависимости стенда. Для первого запуска нужен интернет.', flush=True)
        try:
            subprocess.run([executable, '-m', 'pip', 'install', '--disable-pip-version-check', '--no-cache-dir',
                            'numpy', 'Pillow', 'PyYAML'], check=True)
        except subprocess.CalledProcessError as error:
            raise OSError('Не удалось установить зависимости стенда. Проверьте подключение к интернету.') from error
    return executable


def main():
    if sys.version_info < (3, 10):
        raise SystemExit('Для запуска нужен Python 3.10 или новее.')
    try:
        model, clips, native = find_sources()
        python = local_python()
        print('Собираю модель и 23 анимации. Стенд откроется после завершения подготовки.', flush=True)
        return subprocess.run([python, PROJECT / 'tools' / 'prepare-guardian-lab.py', model, clips,
                               '--native', native, '--expect-clips', '23', '--serve'],
                              cwd=PROJECT).returncode
    except OSError as error:
        print(error, file=sys.stderr)
        return 1


if __name__ == '__main__':
    raise SystemExit(main())
