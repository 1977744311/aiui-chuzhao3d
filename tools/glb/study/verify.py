"""Open one re-exported GLB in a clean Blender process and evaluate its actions."""
from pathlib import Path
import bpy
import json
import math
import sys

if not bpy.app.background:
    raise RuntimeError('Run in Blender background mode')
directory = Path(sys.argv[sys.argv.index('--')+1]).resolve()
metrics = json.loads((directory/'metrics.json').read_text())
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=str(directory/'ellipsoids.glb'))
scene = bpy.context.scene
objects = [x for x in scene.objects if x.type == 'MESH']
triangles = sum(len(x.data.polygons) for x in objects)
actions = list(bpy.data.actions)
if len(objects) != metrics['parts'] or triangles != metrics['exported']['triangles']:
    raise ValueError('Part count or triangle count changed')
if len(actions) != metrics['clips']:
    raise ValueError('Unexpected number of imported clips')
textured = sum(any(node.type == 'TEX_IMAGE' and node.image and node.image.size[0] > 0 and node.image.has_data
                   for mat in obj.data.materials if mat.node_tree
                   for node in mat.node_tree.nodes) for obj in objects)
if textured != metrics['exported']['painted']:
    raise ValueError(f'Expected {metrics["exported"]["painted"]} textured parts, got {textured}')
bindings = {}
for item in scene.objects:
    ad = item.animation_data
    if not ad:
        continue
    if ad.action:
        bindings.setdefault(ad.action, {})[item] = ad.action_slot
    for track in ad.nla_tracks:
        for strip in track.strips:
            if strip.action:
                bindings.setdefault(strip.action, {})[item] = strip.action_slot
    ad.use_nla = False
    ad.action = None

def positions():
    values = [tuple(obj.matrix_world.translation) for obj in objects]
    if not all(math.isfinite(x) for point in values for x in point):
        raise ValueError('Non-finite translation')
    return values

positions()
changing = 0
for action in actions:
    owners = bindings.get(action)
    if not owners:
        raise ValueError('No object owns a channel in this clip')
    for obj, slot in owners.items():
        ad = obj.animation_data
        ad.action = action
        if slot:
            ad.action_slot = slot
    start, end = action.frame_range
    samples = []
    for t in [.125, .5, .875]:
        f = start + t*(end-start)
        scene.frame_set(math.floor(f), subframe=f-math.floor(f))
        samples.append(positions())
    changing += int(samples[0] != samples[1] or samples[0] != samples[2])
    for obj in owners:
        obj.animation_data.action = None
row = dict(blender=bpy.app.version_string, objects=len(objects), triangles=triangles,
           textured=textured, actions=len(actions), sampledFrames=len(actions)*3,
           clipsWithMovingCenters=changing)
with (directory/'blender.json').open('x') as output:
    json.dump(row, output, indent=2)
    output.write('\n')
print('VERIFIED', row)
