#!/usr/bin/env python3
"""Build the local Guardian stand from the supplied GLB and Unity ZIP."""
import argparse
import copy
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
import io
import json
import math
from pathlib import Path
import re
import struct
from tempfile import TemporaryDirectory
import webbrowser
import zipfile

import numpy as np
from PIL import Image, ImageFilter
from guardian_native import read_native_parts


class Glb:
    def __init__(self, document, data=b''):
        self.document = document
        self.data = bytearray(data)

    @classmethod
    def read(cls, path):
        source = path.read_bytes()
        magic, version, length, size, kind = struct.unpack_from('<4sIII4s', source)
        if (magic, version, length, kind) != (b'glTF', 2, len(source), b'JSON'):
            raise ValueError('Expected a GLB 2.0 model')
        document = json.loads(source[20:20 + size])
        length, kind = struct.unpack_from('<I4s', source, 20 + size)
        if kind != b'BIN\x00' or len(source) != 28 + size + length:
            raise ValueError('Expected one embedded binary buffer')
        return cls(document, source[28 + size:])

    def view(self, i):
        view = self.document['bufferViews'][i]
        start = view.get('byteOffset', 0)
        return bytes(self.data[start:start + view['byteLength']])

    def read_array(self, i):
        accessor = self.document['accessors'][i]
        dtype = {5126: '<f4', 5123: '<u2'}[accessor['componentType']]
        width = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4, 'MAT4': 16}[accessor['type']]
        return np.frombuffer(self.view(accessor['bufferView']), dtype, width * accessor['count'],
                             accessor.get('byteOffset', 0)).reshape(-1, width)

    def add_view(self, data):
        self.data.extend(b'\x00' * (-len(self.data) % 4))
        views = self.document.setdefault('bufferViews', [])
        views.append({'buffer': 0, 'byteOffset': len(self.data), 'byteLength': len(data)})
        self.data.extend(data)
        return len(views) - 1

    def add_array(self, values, dtype='<f4', bounds=False):
        values = np.asarray(values, dtype=dtype)
        width = values.shape[1]
        accessor = {
            'bufferView': self.add_view(values.tobytes()), 'count': len(values),
            'componentType': {'<f4': 5126, '<u2': 5123}[dtype],
            'type': {1: 'SCALAR', 2: 'VEC2', 3: 'VEC3', 4: 'VEC4'}[width],
        }
        if bounds:
            accessor.update(min=values.min(axis=0).tolist(), max=values.max(axis=0).tolist())
        items = self.document.setdefault('accessors', [])
        items.append(accessor)
        return len(items) - 1

    def write(self, path):
        self.document['buffers'] = [{'byteLength': len(self.data)}]
        doc = json.dumps(self.document, ensure_ascii=False, separators=(',', ':')).encode()
        doc += b' ' * (-len(doc) % 4)
        self.data.extend(b'\x00' * (-len(self.data) % 4))
        header = struct.pack('<4sIII4s', b'glTF', 2, 28 + len(doc) + len(self.data), len(doc), b'JSON')
        path.write_bytes(header + doc + struct.pack('<I4s', len(self.data), b'BIN\x00') + self.data)


CHANNELS = {
    'm_RotationCurves': 'rotation',
    'm_PositionCurves': 'translation',
    'm_ScaleCurves': 'scale',
}
GROUPS = {
    'A097': 'attack', 'A219': 'attack', 'A240': 'attack',
    'A221': 'heavy', 'A242': 'heavy',
    'A092': 'combo', 'A105': 'combo',
    'A220': 'shield', 'A147': 'parry',
    **{f'A{i}': 'block' for i in range(138, 147)},
}
# The supplied idle alone was exported at 1.17647 times the size of the
# matched GLB and the other clips. Cancel the uniform factor at the hips.
IDLE_IMPORT_SCALE = 0.85
CURVE = re.compile(r'^  - curve:\n(.*?)(?=^  - curve:|\Z)', re.M | re.S)
KEY = re.compile(
    r'^        time: ([^\n]+)\n        value: \{([^\n]+)\}'
    r'\n        inSlope: \{([^\n]+)\}\n        outSlope: \{([^\n]+)\}'
    r'\n        tangentMode: (\d+)\n        weightedMode: (\d+)', re.M)
COMPONENT = re.compile(r'([xyzw]): *([^,}]+)')


def vector(value, width):
    components = dict(COMPONENT.findall(value))
    return [float(components[key]) for key in 'xyzw'[:width]]


def hierarchy(model):
    source = copy.deepcopy(model.document['nodes'])
    roots = [i for i, n in enumerate(source) if n.get('name') == 'Armature']
    if len(roots) != 1 or not np.allclose(source[roots[0]]['scale'], .01):
        raise ValueError('Expected the supplied centimetre Armature')
    armature = roots[0]
    nodes = [{'name': 'GuardianMotion', 'children': [1]}, {'name': 'Armature', 'children': [], 'scale': [.01] * 3}]
    mapping = {'GuardianRig': 0}

    def add(old_index, parent, path):
        old = source[old_index]
        name = old['name']
        path += '/' + name
        node = {k: old[k] for k in ('name', 'translation', 'rotation', 'scale') if k in old}
        index = len(nodes)
        nodes[parent].setdefault('children', []).append(index)
        nodes.append(node)
        mapping[path] = index
        for child in old.get('children', []):
            add(child, index, path)

    for child in source[armature]['children']:
        if 'mesh' not in source[child]:
            add(child, 1, 'GuardianRig')
    return nodes, mapping


def transform(path, kind, values):
    if kind == 'translation':
        values *= [-1, 1, 1]
        if path == 'GuardianRig/Hips':
            values[:] = values[..., [0, 2, 1]] * [100, 100, -100]
        elif path != 'GuardianRig':
            values *= 100
    elif kind == 'rotation':
        values *= [1, -1, -1, 1]
        if path in ('GuardianRig', 'GuardianRig/Hips'):
            x, y, z, w = np.moveaxis(values, -1, 0).copy()
            h = math.sqrt(.5)
            # Remove Unity's fixed -90° rotation from its rig root and bake it
            # into the Hips channel, where this Godot export applies the basis.
            if path == 'GuardianRig':
                components = (x + w, y + z, z - y, w - x)
            else:
                components = (x - w, y + z, z - y, w + x)
            values[:] = np.stack(components, axis=-1) * h
    elif kind == 'scale' and path == 'GuardianRig':
        values[:] = values[..., [0, 2, 1]]
    return values


def convert_clips(archive, model, output):
    nodes, mapping = hierarchy(model)
    motion = Glb({'asset': {'version': '2.0', 'generator': 'Cursed Tower Guardian Lab'},
                  'scene': 0, 'scenes': [{'nodes': [0]}], 'nodes': nodes, 'animations': []})
    metadata = []
    with zipfile.ZipFile(archive) as bundle:
        clips = sorted(info for info in bundle.namelist() if info.endswith('.anim'))
        if not clips:
            raise ValueError('No Unity .anim clips in the archive')
        for entry in clips:
            source = bundle.read(entry).decode('utf-8-sig').replace('\r\n', '\n')
            attrs = dict(re.findall(r'^  (m_\w+):(.*?)(?=^  m_\w+:|\Z)', source, re.M | re.S))
            name = attrs['m_Name'].strip().splitlines()[0]
            frame_rate = float(attrs['m_SampleRate'])
            duration = float(re.search(r'^    m_StopTime: (.+)$', attrs['m_AnimationClipSettings'], re.M)[1])
            if attrs['m_Compressed'].strip() != '0' or any(
                    attrs[key].strip() != '[]' for key in
                    ('m_CompressedRotationCurves', 'm_EulerCurves', 'm_FloatCurves', 'm_PPtrCurves')):
                raise ValueError(f'{name}: unsupported additional Unity curves')
            clip = {'name': name, 'samplers': [], 'channels': []}
            time_cache = {}
            for section, target in CHANNELS.items():
                seen = set()
                width = 4 if target == 'rotation' else 3
                for match in CURVE.finditer(attrs[section]):
                    curve = match[1]
                    path = re.search(r'^    path: (.+)$', curve, re.M)[1].strip()
                    if path not in mapping or path in seen:
                        raise ValueError(f'{name}: unexpected or duplicate bone path {path}')
                    seen.add(path)
                    keys = KEY.findall(curve)
                    if (not keys or len(keys) != curve.count('        time: ') or
                            any(k[4:] != ('0', '0') for k in keys)):
                        raise ValueError(f'{name}: unsupported or incomplete tangents at {path}')
                    times = np.asarray([float(k[0]) for k in keys], dtype='<f4')
                    values = np.asarray([[vector(k[i], width) for i in (2, 1, 3)] for k in keys])
                    if (not np.isfinite(values).all() or not np.isfinite(times).all() or
                            np.any(np.diff(times) <= 0) or abs(times[-1] - duration) > 1e-5):
                        raise ValueError(f'{name}: invalid keys at {path}')
                    transform(path, target, values)
                    if name == 'A000_Idle' and path == 'GuardianRig/Hips':
                        if target == 'scale':
                            if not np.allclose(values[:, 1], 1 / IDLE_IMPORT_SCALE, atol=1e-4):
                                raise ValueError('A000_Idle no longer has the documented uniform import scale')
                            values *= IDLE_IMPORT_SCALE
                        elif target == 'translation':
                            values[..., 1] *= IDLE_IMPORT_SCALE
                    if target == 'rotation':
                        quaternions = values[:, 1]
                        quaternions /= np.linalg.norm(quaternions, axis=1)[:, None]
                        for i in range(1, len(values)):
                            if np.dot(quaternions[i - 1], quaternions[i]) < 0:
                                values[i] *= -1
                    key = times.tobytes()
                    if key not in time_cache:
                        time_cache[key] = motion.add_array(times[:, None], bounds=True)
                    clip['channels'].append({'sampler': len(clip['samplers']),
                                             'target': {'node': mapping[path], 'path': target}})
                    clip['samplers'].append({'input': time_cache[key],
                                             'output': motion.add_array(values.reshape(-1, width)),
                                             'interpolation': 'CUBICSPLINE'})
                if seen != mapping.keys():
                    raise ValueError(f'{name}: missing {target} paths {sorted(mapping.keys() - seen)}')
            metadata.append({'name': name, 'duration': duration, 'fps': frame_rate,
                             'category': GROUPS.get(name.split('_')[0], 'other')})
            motion.document['animations'].append(clip)
        (output / 'LICENSE.txt').write_bytes(bundle.read('LICENSE.txt'))
    motion.write(output / 'motions.glb')
    return metadata


def bell(value, center, width):
    return np.exp(-((value - center) / width) ** 2)


def chest_badge(x, y):
    y = y - 1.325
    radius = np.hypot(x, y)
    angle = np.arctan2(y, x)
    sun = (abs(np.sin(angle * 6)) < .18) & (radius > .013) & (radius < .020)
    sun |= abs(radius - .010) < .0018
    crossed = np.zeros_like(sun)
    for direction in (-1, 1):
        along = (.56 * direction * x + .828 * y)
        across = (.828 * x - .56 * direction * y)
        crossed |= (abs(across) < .0022) & (along > -.030) & (along < .032)
        crossed |= (abs(across) < .008) & (abs(along + .020) < .002)
        crossed |= (abs(across) + abs(along + .032) < .0035)
    return sun | crossed | (abs(radius - .035) < .0019)


def mark_distance(x, y, points):
    distance = np.full_like(x, 1.0)
    for (ax, ay), (bx, by) in zip(points, points[1:]):
        dx, dy = bx - ax, by - ay
        t = np.clip(((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy), 0, 1)
        distance = np.minimum(distance, np.hypot(x - (ax + t * dx), y - (ay + t * dy)))
    return distance


def surface_kind(x, y, z, rgb):
    r, g, b = np.moveaxis(rgb, -1, 0)
    bone_color = (r > 133) & (g > 115) & (b > .57 * r) & (g > .79 * r)
    # Keep the eye sockets, nasal cavity, jaw and rear skull with the face.
    head = y > 1.529
    face = (abs(x) < (.081 + .024 * bell(y, 1.63, .060))) & (z > .032)
    face &= (y < 1.663 + .036 * np.clip(abs(x) / .098, 0, 1))
    brow_post = (abs(x) < .018) & (y > 1.653) & (z > .106) & ~bone_color
    bone_head = head & (face | (bone_color & (z > .020) & (y < 1.709))) & ~brow_post
    helmet = head & ~bone_head
    torso = (y >= 1.086) & (y < 1.532) & (abs(x) < .254)
    neck = (abs(x) < .071) & (y > 1.438) & bone_color
    shoulder = (abs(x) > .158) & (y > 1.285) & (y < 1.545)
    shin = (y > .134) & (y < .558) & ((y > .185) & (y < .515) | ~bone_color)
    belt = (y > 1.005) & (y < 1.112) & (abs(x) < .239)
    skirt = (y > .623) & (y < 1.071) & (abs(x) < .236)
    cloth = skirt & (r > 1.23 * g) & (g < 79) & (abs(x) < .207)
    armor = (torso & ~neck) | (shoulder & ~bone_color) | shin
    armor |= belt | (skirt & ~bone_color & ~cloth)
    return armor & ~head, helmet, cloth


def paint(source, texture, indices, positions, uv, native=False):
    original = np.asarray(texture.convert('RGB'), dtype=np.float32)
    pixels = original.copy()
    alpha = np.full(original.shape[:2], 255, dtype=np.uint8)
    mask = np.zeros_like(original, dtype=np.uint8)
    width, height = texture.size
    coordinates = uv * [width, height] - .5
    # Build a position map in the original UV layout. Leave padding of the
    # original islands intact and slightly extend the paint at triangle edges.
    for triangle in indices:
        points = coordinates[triangle]
        left, top = np.maximum(np.floor(points.min(axis=0)).astype(int) - 1, 0)
        right, bottom = np.minimum(np.ceil(points.max(axis=0)).astype(int) + 1, [width - 1, height - 1])
        a, b, c = points
        d, e = b - a, c - a
        determinant = d[0] * e[1] - d[1] * e[0]
        if abs(determinant) < 1e-6:
            continue
        yy, xx = np.mgrid[top:bottom + 1, left:right + 1]
        u = ((xx - a[0]) * e[1] - (yy - a[1]) * e[0]) / determinant
        v = ((yy - a[1]) * d[0] - (xx - a[0]) * d[1]) / determinant
        inside = (u >= -.045) & (v >= -.045) & (u + v <= 1.045)
        if not inside.any():
            continue
        yy, xx = yy[inside], xx[inside]
        u, v = u[inside, None], v[inside, None]
        a, b, c = positions[triangle]
        x, y, z = (a + (b - a) * u + (c - a) * v).T
        rgb = original[yy, xx]
        armor, helmet, cloth = surface_kind(x, y, z, rgb)
        metal = armor | helmet
        bone = ~(metal | cloth)
        gray_steel = (rgb[:, 0] - rgb[:, 2] < 25) | (rgb[:, 0] < 97)
        age = np.sin(x * 97 + z * 54) * np.cos(y * 132 - z * 43)
        out = rgb.copy()
        out[metal & gray_steel] *= [.81, .84, .88]
        out[metal & ~gray_steel] *= [.92, .88, .82]
        out[bone] *= np.array([.91, .87, .81]) + (.03 * age[bone, None])
        out[cloth] *= [.89, .91, 1.08]
        out[cloth] += [3, 0, 7]

        badge_area = metal & (z > .104) & (abs(x) < .049) & (abs(y - 1.325) < .060)
        painted_plate = badge_area & ~gray_steel & (abs(x) / .038 + abs(y - 1.325) / .060 < 1.22)
        out[painted_plate] = rgb[painted_plate] * [.38, .43, .65]
        badge = badge_area & chest_badge(x, y)
        out[badge] = [170, 134, 82] + .16 * (rgb[badge] - 112)
        if not native:
            crack = mark_distance(x, y, [(.047, 1.694), (.058, 1.680), (.052, 1.673), (.067, 1.660), (.079, 1.653)])
            crack = bone & (z > .053) & (crack < .0021)
            out[crack] *= [.38, .34, .31]
            chip = bone & (z > .101) & (np.hypot((x + .015) * 1.3, y - 1.557) < .004)
            out[chip] *= .53
        scratches = mark_distance(x, y, [(-.262, 1.470), (-.288, 1.452), (-.298, 1.427),
                                         (-.317, 1.415), (-.325, 1.417)])
        scars = metal & (z > .020) & (scratches < .0019)
        out[scars] = out[scars] * .53 + [26, 23, 18]
        nicks = mark_distance(x, y, [( .027, 1.791), (.019, 1.781), (.033, 1.776), (.028, 1.770)])
        nicks = helmet & (z > .054) & (nicks < .0018)
        out[nicks] *= .59
        for points in [[(-.085,.731),(-.076,.762),(-.080,.779)],
                       [(.045,.700),(.056,.728),(.049,.743)]]:
            fray = mark_distance(x,y,points)
            cloth_front = cloth & (z > .025)
            out[cloth_front & (fray < .0038)] *= .57
            alpha[yy[cloth_front & (fray < .0019)],xx[cloth_front & (fray < .0019)]] = 0
        pixels[yy, xx] = np.clip(out, 0, 255)
        mask[yy, xx] = 255 * np.stack([armor, helmet, cloth], axis=-1).astype(np.uint8)
    texture = Image.fromarray(np.dstack([pixels.astype(np.uint8),alpha]))
    stream = io.BytesIO()
    texture.save(stream, format='PNG')
    replacement = stream.getvalue()
    embedded = source.document['images'][0]
    original_view = source.document['bufferViews'][embedded['bufferView']]
    offset = original_view.get('byteOffset', 0)
    if len(source.data) - offset - original_view['byteLength'] <= 3:
        source.data[offset:] = replacement
        original_view['byteLength'] = len(replacement)
    else:
        embedded['bufferView'] = source.add_view(replacement)
    source.document['materials'][0].update(alphaMode='MASK',alphaCutoff=.5)
    return Image.fromarray(mask).filter(ImageFilter.MaxFilter(5))


def use_unity_parts(model, positions, uv, faces, texture, updated, normal, native):
    imported, imported_normals, bones = native
    # One mesh contains both skull and helmet. Keep every shared edge and all
    # helmet vertices at the previous coordinates to preserve its fit and trim.
    centers = positions[faces].mean(axis=1)
    samples = uv[faces].mean(axis=1)
    tex = np.asarray(texture.convert('RGB'))
    px = np.clip((samples * [tex.shape[1], tex.shape[0]]).astype(int), 0, [tex.shape[1]-1, tex.shape[0]-1])
    _, helmet, _ = surface_kind(*centers.T, tex[px[:, 1], px[:, 0]].astype(np.float32))
    _, welded = np.unique(positions, axis=0, return_inverse=True)
    face_groups = welded[faces]
    skull = np.isin(welded, face_groups[(centers[:, 1] > 1.529) & ~helmet])
    skull &= ~np.isin(welded, face_groups[helmet])
    updated[skull] = imported[skull]
    normal[skull] = imported_normals[skull]

    attrs = model.document['meshes'][0]['primitives'][0]['attributes']
    joints = model.read_array(attrs['JOINTS_0'])
    weights = model.read_array(attrs['WEIGHTS_0'])
    bind = model.read_array(model.document['skins'][0]['inverseBindMatrices'])
    for name in ('LeftHand', 'RightHand'):
        joint = bones.index(name)
        hand = np.sum(weights * (joints == joint), axis=1) > .95
        updated[hand] = imported[hand]
        normal[hand] = imported_normals[hand]
        if name == 'RightHand':
            # The existing sword stays in place. Seat the Unity palm and digits
            # as one piece, blending the small correction only at the wrist.
            inverse = bind[joint].reshape(4, 4).T.astype(np.float64)
            matrix = np.linalg.inv(inverse)
            local = imported[hand] @ inverse[:3, :3].T + inverse[:3, 3]
            c, s = math.cos(.2), math.sin(.2)
            rotation = np.array([[c, -s, 0], [s, c, 0], [0, 0, 1]])
            pivot = np.array([1.4, 12.2, .3])
            fitted = (local - pivot) @ rotation.T + pivot + [-1.4, .7, 1.4]
            blend = np.clip((local[:, 1] - 1.2) / 6., 0, 1)[:, None]
            blend = blend * blend * (3 - 2 * blend)
            local += blend * (fitted - local)
            updated[hand] = local @ matrix[:3, :3].T + matrix[:3, 3]
            turned = normal[hand] @ (matrix[:3, :3] @ rotation @ inverse[:3, :3]).T
            turned = normal[hand] + blend * (turned - normal[hand])
            normal[hand] = turned / np.linalg.norm(turned, axis=1)[:, None]


def make_variant(model, output, native=None):
    source = Glb(copy.deepcopy(model.document), model.data)
    primitive = source.document['meshes'][0]['primitives'][0]
    attrs = primitive['attributes']
    positions = source.read_array(attrs['POSITION'])
    uv = source.read_array(attrs['TEXCOORD_0'])
    indices = source.read_array(primitive['indices']).reshape(-1, 3)
    texture = Image.open(io.BytesIO(source.view(source.document['images'][0]['bufferView'])))
    mask = paint(source, texture, indices, positions, uv, native=native is not None)
    if native is None:
        mask.save(output / 'surfaces.png')

    # Offsets are in the source mesh's metres. Coincident vertices retain
    # identical offsets across UV seams; the rig and bind data stay byte-identical.
    x, y, z = positions.T
    front = np.clip((z - .040) / .050, 0, 1)
    delta = np.zeros_like(positions)
    delta[:, 0] += .0035 * np.sign(x) * bell(x, .064, .037) * bell(y, 1.621, .034) * front
    delta[:, 1] += .0030 * bell(x, .051, .034) * bell(y, 1.675, .022) * front
    delta[:, 1] -= .0035 * bell(x, -.033, .055) * bell(y, 1.548, .025) * front
    delta[:, 1] += .0030 * bell(x, -.014, .009) * bell(y, 1.563, .010) * front
    delta[:, 0] += .0070 * bell(x, 0, .046) * bell(y, 1.823, .058)
    delta[:, 1] -= .0090 * bell(x, .110, .027) * bell(y, 1.558, .037)
    delta[:, 1] -= .0120 * bell(x, -.246, .079) * bell(y, 1.432, .040)
    delta[:, 2] -= .0040 * bell(x, -.266, .040) * bell(y, 1.443, .037) * front
    emblem = np.clip(1 - (abs(x) / .044 + abs(y - 1.325) / .064) ** 2, 0, 1)
    delta[:, 2] -= .020 * emblem * front
    delta[:, 1] += .018 * np.sin(x * 86) * bell(y, .713, .090) * (abs(x) < .205)
    updated = positions + delta
    # Keep the authored smoothing and adjust normals by the change in the area-
    # weighted triangle normals. Contributions at hard edges remain separate.
    normal = source.read_array(attrs['NORMAL'])
    shift = np.zeros_like(normal)
    old, new = positions[indices], updated[indices]
    diff = np.cross(new[:, 1] - new[:, 0], new[:, 2] - new[:, 0])
    diff -= np.cross(old[:, 1] - old[:, 0], old[:, 2] - old[:, 0])
    area = np.linalg.norm(np.cross(old[:, 1] - old[:, 0], old[:, 2] - old[:, 0]), axis=1)
    weights = np.zeros(len(normal), dtype=np.float32)
    for i in range(3):
        np.add.at(shift, indices[:, i], diff)
        np.add.at(weights, indices[:, i], area)
    normal = normal + shift / np.maximum(weights[:, None], 1e-8)
    normal /= np.maximum(np.linalg.norm(normal, axis=1)[:, None], 1e-8)
    if native is not None:
        use_unity_parts(model, positions, uv, indices, texture, updated, normal, native)
    attrs['POSITION'] = source.add_array(updated, bounds=True)
    attrs['NORMAL'] = source.add_array(normal)
    source.write(output / ('tower-guardian-native.glb' if native is not None else 'tower-guardian.glb'))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('model', type=Path, nargs='?', default=Path('SkeletonGuardian.glb'))
    parser.add_argument('animations', type=Path, nargs='?', default=Path('SkeletonGuardian-Combat-Animations.zip'))
    parser.add_argument('--native', type=Path, help='Unity ZIP with Native and SkeletonGuardian.prefab')
    parser.add_argument('--expect-clips', type=int, help='require this many animation clips before serving')
    parser.add_argument('--serve', action='store_true', help='open the stand on a free port on localhost')
    args = parser.parse_args()
    project = Path(__file__).resolve().parents[1]
    output = project / '.guardian-local'
    output.mkdir(exist_ok=True)
    original = Glb.read(args.model)
    native = read_native_parts(args.native, original) if args.native else None
    with TemporaryDirectory(dir=output) as temp:
        staging = Path(temp)
        clips = convert_clips(args.animations, original, staging)
        if args.expect_clips is not None and len(clips) != args.expect_clips:
            parser.error(f'В архиве {len(clips)} клипов. Стенду нужны все {args.expect_clips}.')
        make_variant(original, staging)
        if native is not None:
            make_variant(original, staging, native)
        if args.model.resolve() != (output / 'original.glb').resolve():
            (staging / 'original.glb').write_bytes(args.model.read_bytes())
        for resource in staging.iterdir():
            resource.replace(output / resource.name)
        manifest = {'clips': clips, 'nativeParts': native is not None}
        (staging / 'clips.json').write_text(json.dumps(manifest, indent=2) + '\n', encoding='utf-8')
        (staging / 'clips.json').replace(output / 'clips.json')
    print(f'{len(clips)} clips prepared in {output}')
    if args.serve:
        handler = partial(SimpleHTTPRequestHandler, directory=str(project))
        with ThreadingHTTPServer(('127.0.0.1', 0), handler) as server:
            url = f'http://127.0.0.1:{server.server_port}/guardian-lab.html'
            print(url, flush=True)
            if not webbrowser.open(url):
                print('Откройте указанный адрес в браузере.', flush=True)
            try:
                server.serve_forever()
            except KeyboardInterrupt:
                pass


if __name__ == '__main__':
    main()
