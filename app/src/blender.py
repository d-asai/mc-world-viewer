# Run by Blender when "Open in Blender" is used: loads the model and shows it with its textures, in daylight.
import os
import sys

import bpy
from mathutils import Vector

path = sys.argv[sys.argv.index("--") + 1]
scene = bpy.context.scene

for name in ("Cube", "Light"):  # what an empty Blender starts with
    ob = bpy.data.objects.get(name)
    if ob:
        bpy.data.objects.remove(ob)
before = set(scene.objects)
bpy.ops.import_scene.gltf(filepath=path)
os.remove(path)  # Blender now holds the model and its textures itself
meshes = [o for o in scene.objects if o not in before and o.type == "MESH"]
corners = [o.matrix_world @ Vector(c) for o in meshes for c in o.bound_box]
low = Vector([min(c[i] for c in corners) for i in range(3)])
high = Vector([max(c[i] for c in corners) for i in range(3)])
middle, size = (low + high) / 2, max((high - low).length, 1.0)

sun = bpy.data.objects.new("Sun", bpy.data.lights.new("Sun", "SUN"))
sun.data.energy = 3.0
sun.data.angle = 0.03
sun.rotation_euler = (0.75, 0.12, 0.6)
sun.location = middle + Vector((0, 0, size))
scene.collection.objects.link(sun)

sky = bpy.data.worlds.new("Daylight")
if sky.node_tree is None:
    sky.use_nodes = True
back = next((n for n in sky.node_tree.nodes if n.type == "BACKGROUND"), None)
if back:
    back.inputs["Color"].default_value = (0.42, 0.62, 0.95, 1)
    back.inputs["Strength"].default_value = 0.7
scene.world = sky
scene.view_settings.view_transform = "Standard"  # the default one makes block colours pale

camera = scene.camera
if camera is None:
    camera = bpy.data.objects.new("Camera", bpy.data.cameras.new("Camera"))
    scene.collection.objects.link(camera)
    scene.camera = camera
toward = Vector((-0.62, 0.62, -0.48)).normalized()
camera.rotation_euler = toward.to_track_quat("-Z", "Y").to_euler()
camera.location = middle - toward * size * 1.25
camera.data.clip_end = max(1000.0, size * 5)

for screen in bpy.data.screens:
    for area in screen.areas:
        for space in area.spaces:
            if space.type != "VIEW_3D":
                continue
            space.shading.color_type = "TEXTURE"  # so the Solid view is not grey either
            space.shading.type = "MATERIAL"
            space.shading.use_scene_lights = True
            space.shading.use_scene_world = True
            space.clip_end = max(1000.0, size * 5)
            view = space.region_3d
            if view:
                view.view_perspective = "PERSP"
                view.view_rotation = toward.to_track_quat("-Z", "Y")
                view.view_location = middle
                view.view_distance = size * 1.1
