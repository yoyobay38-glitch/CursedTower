"""Read the Guardian prefab and mesh from a Unity text export."""
from collections import defaultdict
from itertools import product
from pathlib import PurePosixPath
import re
from zipfile import ZipFile

import numpy as np


def read_prefab(archive):
    # PyYAML is only needed when preparing the optional Unity model.
    import yaml

    with ZipFile(archive) as bundle:
        entries = bundle.namelist()
        prefab_file = next(p for p in entries if PurePosixPath(p).name == 'SkeletonGuardian.prefab')
        prefab = bundle.read(prefab_file).decode('utf-8-sig')
        parts = re.split(r'^--- !u!(\d+) &(-?\d+)\s*\n', prefab, flags=re.M)
        objects = {int(parts[i + 1]): yaml.safe_load(parts[i + 2]) for i in range(1, len(parts), 3)}
        renderer = next(item['SkinnedMeshRenderer'] for item in objects.values() if 'SkinnedMeshRenderer' in item)
        bones = []
        for joint in renderer['m_Bones']:
            transform = objects[joint['fileID']]['Transform']
            bones.append(objects[transform['m_GameObject']['fileID']]['GameObject']['m_Name'])
        guid = renderer['m_Mesh']['guid']
        for meta in entries:
            if '/Native/' in '/' + meta and meta.endswith('.asset.meta'):
                fields = yaml.safe_load(bundle.read(meta))
                if fields.get('guid') == guid:
                    source = bundle.read(meta.removesuffix('.meta')).decode('utf-8-sig')
                    return yaml.safe_load(source.split('\n', 3)[3])['Mesh'], bones
    raise ValueError('Mesh linked by SkeletonGuardian.prefab not found in Native')


def vertex_mapping(native_pos, native_uv, native_normal, positions, uv, normals):
    """Match the exported mesh despite reordered vertices and split UV seams."""
    scale = 100_000
    cells = defaultdict(list)
    for i, cell in enumerate(np.floor(native_pos * scale).astype(int)):
        cells[tuple(cell)].append(i)
    neighbors = list(product((-1, 0, 1), repeat=3))
    mapping = []
    for i, cell in enumerate(np.floor(positions * scale).astype(int)):
        x, y, z = cell
        candidates = [j for dx, dy, dz in neighbors for j in cells.get((x + dx, y + dy, z + dz), ())]
        if not candidates:
            raise ValueError(f'Unity surface differs from the GLB at vertex {i}')
        pos_error = np.linalg.norm(native_pos[candidates] - positions[i], axis=1)
        uv_error = np.linalg.norm(native_uv[candidates] - uv[i], axis=1)
        usable = (pos_error < 2e-6) & (uv_error < 2e-6)
        if not usable.any():
            raise ValueError(f'Unity UV or position differs from the GLB at vertex {i}')
        normal_error = np.linalg.norm(native_normal[candidates] - normals[i], axis=1)
        score = np.where(usable, pos_error + uv_error + .035 * normal_error, np.inf)
        mapping.append(candidates[np.argmin(score)])
    return np.array(mapping)


def check_triangles(mesh, count, native_pos, mapping, indices):
    if mesh['m_IndexFormat'] != 0:
        raise ValueError('Expected 16-bit Unity triangle indices')
    # This text export appends "y" after the declared hex index payload.
    encoded = mesh['m_IndexBuffer'].removesuffix('y')
    if len(encoded) != count * 4:
        raise ValueError('Incomplete Unity triangle data')
    native_indices = np.frombuffer(bytes.fromhex(encoded), '<u2').reshape(-1, 3)
    _, welded = np.unique(native_pos, axis=0, return_inverse=True)

    def sorted_triangles(faces):
        rows = np.sort(welded[faces], axis=1)
        return rows[np.lexsort(rows.T)]

    if not np.array_equal(sorted_triangles(native_indices), sorted_triangles(mapping[indices])):
        raise ValueError('Unity and GLB triangle connectivity differs')


def read_native_parts(archive, model):
    mesh, native_bones = read_prefab(archive)
    doc = model.document
    primitive = doc['meshes'][0]['primitives'][0]
    skin = doc['skins'][0]
    if native_bones != [doc['nodes'][j]['name'] for j in skin['joints']]:
        raise ValueError('The Unity prefab and GLB do not share the same skin skeleton')
    vertices = mesh['m_VertexData']
    channels = [(c['stream'], c['offset'], c['format'], c['dimension']) for c in vertices['m_Channels']]
    present = {i: c for i, c in enumerate(channels) if c[3]}
    if present != {0:(0,0,0,3), 1:(0,12,0,3), 2:(0,24,0,4), 4:(1,0,0,2),
                   12:(2,0,0,4), 13:(2,16,10,4)}:
        raise ValueError('Unsupported Unity mesh vertex streams')
    triangles = mesh['m_SubMeshes']
    expected = doc['accessors'][primitive['indices']]['count']
    if len(triangles) != 1 or triangles[0]['indexCount'] != expected or triangles[0]['topology'] != 0:
        raise ValueError('Unexpected Unity triangle count')
    count = vertices['m_VertexCount']
    data = bytes.fromhex(vertices['_typelessdata'])
    uv_start = (count * 40 + 15) & ~15
    geom = np.frombuffer(data, '<f4', count * 10).reshape(count, 10)
    native_pos = geom[:, :3][:, [0, 2, 1]] * [-1, 1, -1]
    native_normal = geom[:, 3:6][:, [0, 2, 1]] * [-1, 1, -1]
    native_uv = np.frombuffer(data, '<f4', count * 2, uv_start).reshape(count, 2) * [1, -1] + [0, 1]
    attributes = primitive['attributes']
    p, uv, n = [model.read_array(attributes[key]) for key in ('POSITION','TEXCOORD_0','NORMAL')]
    index = vertex_mapping(native_pos, native_uv, native_normal, p, uv, n)
    check_triangles(mesh, expected, native_pos, index, model.read_array(primitive['indices']).reshape(-1, 3))
    return native_pos[index], native_normal[index], native_bones
