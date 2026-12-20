"""Build a small self-contained Blender GLB for the converter.
Run with a new background process. Uses ordinary Blender primitives and meshes.
"""
import math
from pathlib import Path
import bpy

if not bpy.app.background:
    raise RuntimeError("Use a separate Blender background process")
bpy.ops.wm.read_factory_settings(use_empty=True)

def tint(name, rgb):
    mat=bpy.data.materials.new(name)
    def linear(s):
        v=int(s,16)/255
        return v/12.92 if v<=.04045 else ((v+.055)/1.055)**2.4
    mat.diffuse_color=tuple(linear(rgb[i:i+2]) for i in (0,2,4))+(1,)
    mat.use_nodes=True
    for node in mat.node_tree.nodes:
        if node.type=='BSDF_PRINCIPLED':
            node.inputs['Base Color'].default_value=mat.diffuse_color
            node.inputs['Roughness'].default_value=.53
    return mat

sun=tint('Safety yellow','ffb61e')
gold=tint('Amber','e88a19')
cream=tint('Ceramic','ffebbe')
red=tint('Vermilion','f34c29')
dark=tint('Ink','13354a')
brass=tint('Brass','bf672a')
sea=tint('Sea glass','06b7c3')
ice=tint('Ice','bff6e8')

def finish(name,color):
    obj=bpy.context.object
    obj.name=name
    obj.data.materials.append(color)
    for face in obj.data.polygons:
        face.use_smooth=True
    return obj

def ball(name,p,r,color):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=20, ring_count=10, location=p)
    obj=finish(name,color)
    obj.scale=r
    return obj

def shaft(name,p,r,h,color,direction='z'):
    angles={'z':(0,0,0),'x':(0,math.pi/2,0),'y':(math.pi/2,0,0)}
    bpy.ops.mesh.primitive_cylinder_add(vertices=24, radius=r, depth=h, location=p, rotation=angles[direction])
    obj=finish(name,color)
    edge=obj.modifiers.new('Rounded lip','BEVEL')
    edge.width=min(h*.2,r*.14)
    edge.segments=2
    return obj

def fin(name,p,dims,color,angle=0):
    bpy.ops.mesh.primitive_cube_add(size=1,location=p,rotation=(0,angle,0))
    obj=finish(name,color)
    obj.dimensions=dims
    bpy.ops.object.transform_apply(location=False,rotation=False,scale=True)
    edge=obj.modifiers.new('Rounded corners','BEVEL')
    edge.width=min(dims)*.43
    edge.segments=3

# A lathed fuselage with a blunt bow, cylindrical midsection and tapered stern.
stations=[(-1.65,.08),(-1.61,.35),(-1.5,.56),(-1.32,.73),(-1.05,.84),(-.68,.89),
          (-.18,.89),(.2,.85),(.64,.74),(1.1,.57),(1.54,.37),(1.84,.27),(1.9,.22)]
sides=32
verts=[(x,r*math.cos(2*math.pi*i/sides),r*math.sin(2*math.pi*i/sides)) for x,r in stations for i in range(sides)]
faces=[tuple(reversed(range(sides)))]
for j in range(len(stations)-1):
    for i in range(sides):
        a=j*sides+i
        b=j*sides+(i+1)%sides
        faces.append((a,b,b+sides,a+sides))
faces.append(tuple(range(len(verts)-sides,len(verts))))
data=bpy.data.meshes.new('Hull')
data.from_pydata(verts,[],faces)
data.update()
hull=bpy.data.objects.new('Hull',data)
bpy.context.collection.objects.link(hull)
hull.data.materials.append(sun)

for s in (-1,1):
    side='port' if s<0 else 'starboard'
    shaft(side+' bezel',(-.67,s*.84,.04),.49,.2,dark,'y')
    shaft(side+' ceramic lip',(-.67,s*.94,.04),.415,.13,cream,'y')
    ball(side+' lens',(-.67,1.02*s,.04),(.34,.125,.34),sea)
    ball(side+' gleam',(-.795,1.129*s,.17),(.066,.025,.075),ice)
    shaft(side+' hatch',(.35,s*.782,.045),.22,.14,dark,'y')
    ball(side+' hatch glass',(.35,s*.86,.045),(.153,.048,.153),sea)
    fin(side+' stabilizer',(1.42,s*.49,-.04),(.69,.75,.12),red)
    shaft(side+' skid',(-.24,s*.46,-.927),.105,1.87,dark,'x')
    for x in (-.9,.36):
        shaft(side+' stanchion',(x,.46*s,-.71),.085,.44,brass)
shaft('Conning tower',(-.32,0,.87),.43,.37,gold)
shaft('Tower lid',(-.32,0,1.08),.38,.16,red)
shaft('Periscope',(-.32,0,1.38),.107,.58,cream)
shaft('Periscope head',(-.44,0,1.66),.145,.49,dark,'x')
shaft('Periscope light',(-.70,0,1.66),.12,.08,sea,'x')
fin('Rudder',(1.48,0,.32),(.58,.2,1.12),red,.31)
shaft('Tail coupling',(1.85,0,0),.3,.34,dark,'x')
shaft('Spindle',(2.1,0,0),.11,.36,brass,'x')
for i in range(3):
    a=2*math.pi*i/3-.32
    blade=ball('Blade '+str(i+1),(2.25,.32*math.cos(a),.32*math.sin(a)),(.085,.34,.115),red)
    blade.rotation_euler.x=a
ball('Propeller hub',(2.3,0,0),(.138,.16,.16),cream)
target=Path(__file__).resolve().with_name('dive.glb')
bpy.ops.export_scene.gltf(filepath=str(target),export_format='GLB',export_apply=True,export_yup=True,export_animations=False,export_cameras=False,export_lights=False)
