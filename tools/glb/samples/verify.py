"""Verify the six static benchmark exports using a fresh Blender process."""
import bpy
import json
import sys
from pathlib import Path
from mathutils import Matrix, Vector

if not bpy.app.background:
    raise RuntimeError('Use Blender in background mode')
dest = Path(sys.argv[sys.argv.index('--') + 1]).resolve()
rows = []
for entry in json.loads((dest/'results.json').read_text())['rows']:
    directory = dest/entry['name']
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=str(directory/'adapted.glb'))
    asset = json.loads((directory/'asset.json').read_text())
    report = json.loads((directory/'report.json').read_text())['source']
    scale = report['unitsPerMetre']
    x, y, z = report['sourceCenter']
    origin = Vector((x, -z, y))
    parts = {p['id']: p for g in asset['groups'] for p in g['parts']}
    instances = [o for o in bpy.context.scene.objects if o.type == 'MESH']
    triangles = sum(len(o.data.polygons) for o in instances)
    if len(instances) != len(parts) or triangles != entry['exported']['triangles']:
        raise ValueError('Instance or triangle count changed in Blender')
    max_pos = max_shape = 0
    for obj in instances:
        part = parts[obj.name]
        a, b, c = part['center']
        expected = Vector((a,c,b))
        actual = (obj.matrix_world.translation-origin)*scale
        max_pos = max(max_pos, (expected-actual).length)
        axes = Matrix([(r,t,s) for r,s,t in part['axes']]).transposed()
        matrix = obj.matrix_world.to_3x3()*scale
        delta = axes@axes.transposed() - matrix@matrix.transposed()
        max_shape = max(max_shape, max(abs(v) for row in delta for v in row))
    if max_pos > .005 or max_shape > .08:
        raise ValueError(f'Transform drift: {max_pos}, {max_shape}')
    rows.append(dict(name=entry['name'],objects=len(instances),triangles=triangles,
                     maxCenterDelta=max_pos,maxShapeMatrixDelta=max_shape))
    print('CHECK',rows[-1])
with (dest/'blender.json').open('x') as f:
    json.dump(dict(blender=bpy.app.version_string,rows=rows),f,indent=2)
    f.write('\n')
