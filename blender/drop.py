import bpy as b,os
from mathutils import Vector as V,Quaternion as Q
from math import *
os.chdir(os.path.dirname(os.path.abspath(__file__)))
b.ops.wm.read_factory_settings(use_empty=True)
s=b.context.scene;s.render.fps=60
b.ops.import_scene.gltf(filepath=os.path.abspath('SIFENG_DJ.glb'))
a=next(x for x in s.objects if x.type=='ARMATURE')
assert not a.animation_data and not any(p.constraints for p in a.pose.bones)
B=a.pose.bones
def ease(x):
 x=min(1,max(0,x));return x*x*(3-2*x)
# The source binds some front jacket vertices to the toes. Transfer only
# those stray weights into the local hip/thigh blend before baking.
for obj in s.objects:
 if obj.type!='MESH':continue
 groups=obj.vertex_groups
 for v in obj.data.vertices:
  if v.co.z<.35:continue
  for side in ['.L','.R']:
   toe=groups.get('Toe'+side)
   if not toe:continue
   weight=next((g.weight for g in v.groups if g.group==toe.index),0)
   if not weight:continue
   hip=ease((v.co.z-.77)/.22)
   toe.remove([v.index])
   groups['Thigh'+side].add([v.index],weight*(1-hip),'ADD')
   groups['Hips'].add([v.index],weight*hip,'ADD')
def rot(axis,x):return Q({'X':(1,0,0),'Y':(0,1,0),'Z':(0,0,1)}[axis],x)
def aim(n,v):
 p=B[n].bone
 return (p.tail_local-p.head_local).rotation_difference(V(v))
# The last four seconds form a single phrase. Its three internal contacts
# share poses across beats. The game supplies the ballistic travel.
names=['Grand jete','Tour en l air','Arabesque','Attitude','Pirouette','Port de bras','Finale','Petit saute','Swan tuck','Developpe','Soubresaut',
       'Reverse passe','Double pirouette','Curtain call',
       'Croise','Tour passe','Grand jete en avant','Swan recovery']
s.frame_end=1+60*len(names)
last={}
for f in range(s.frame_end):
 s.frame_set(f+1)
 section=min(len(names)-1,f//60);u=(f-60*section)/60
 # Bonus phrases share their takeoff and landing with the base jump.
 sequence=section>=14
 step=section-14
 clip={11:1,12:4,13:6,14:2,15:1,16:0,17:8}.get(section,section)
 reverse=section==11
 double=section==12
 salute=section==13
 if f%60==0 and f+1<s.frame_end:s.timeline_markers.new(names[section],frame=f+1)
 def ramp(x,y):return ease((u-x)/(y-x))
 def phrase(a,c,d,e):return ramp(a,c)*(1-ramp(d,e))
 dip=phrase(0,.115,.12,.265)
 air=phrase(.22,.54,.645,.99)
 arms=phrase(.11,.49,.66,.99)
 # Accents snap open, then hold the silhouette while the root keeps travelling.
 if clip in (0,8,9):
  air=phrase(.22,.46,.72,.99)
  arms=phrase(.12,.45,.72,1)
 # The shoulders initiate the takeoff. Delay the hips until the feet
 # unload, then let the shoulders lead the return to the landing pose.
 facing=[1.31,0,1.34,-1.22,0,0,1.36,.04,-.50,.48,-.86][clip]
 turn=facing*phrase(.22,.51,.67,.99)
 lead=facing*(phrase(.13,.45,.63,.96)-phrase(.22,.51,.67,.99))
 spot=0
 if clip in (1,6):
  # Jump with the feet together. Spin the other way for the finale,
  # opening into the split only after the face comes back into view.
  finale=clip==6
  air=phrase(.54,.72,.79,1) if finale else phrase(.2,.42,.76,.99)
  arms=phrase(.08,.37,.79,1)
  direction=-1 if finale or reverse else 1
  end=.69 if finale else .97
  phase=(u-.20)/(end-.20)
  spin=direction*2*pi*ease(phase)
  turn+=spin
  lead+=direction*(.38*phrase(.08,.27,.29,.49)-.26*phrase(end-.22,end-.08,end-.06,end))
  spot=max(-1.05,min(1.05,direction*2*pi*ease((phase-.29)/.42)-spin-lead))
 elif clip==4:
  air=phrase(.1,.31,.78,.98)
  arms=phrase(.06,.3,.77,1)
  # Spot twice on the long bridge, keeping the supporting toe planted.
  if double:
   turn=4*pi*ramp(.12,.90)
   half=turn/(2*pi)
   gaze=2*pi*(ease((half-.25)/.5)+ease((half-1.25)/.5))
  else:
   turn=2*pi*ramp(.22,.80)
   gaze=2*pi*ramp(.395,.625)
  spot=max(-1.05,min(1.05,gaze-turn))
 elif clip==5:
  air=arms=sin(pi*u)**2;dip=0;turn=-.27*air
 # Rotate the pelvis only in flight. Keep the landing direction through
 # the next plié. The eyes spot the front before the shoulders finish.
 if sequence:
  headings=(0,-.94,.60,1.03,0)
  start,end=headings[step:step+2]
  apex=(-1.26,0,1.39,-.42)[step]
  enter,leave=ramp(.22,.50),ramp(.68,.97)
  turn=start+(apex-start)*enter+(end-apex)*leave
  lead=(apex-start)*(ramp(.10,.41)-enter)+(end-apex)*(ramp(.59,.91)-leave)
  spot=0
  if step==1:
   # A single continuous turn with a raised knee, then open into the leap.
   sweep=2*pi+end-start
   turn=start+sweep*ramp(.22,.965)
   lead=.34*phrase(.09,.26,.29,.48)-.21*phrase(.69,.83,.88,.98)
   spot=max(-1.03,min(1.03,sweep*(ramp(.43,.75)-ramp(.22,.965))-lead))
  # Separate the hand-off at each contact from the airborne silhouette.
  incoming=1-ramp(.16,.51)
  outgoing=ramp(.67,1)
  def carry(values):return values[step]*incoming+values[step+1]*outgoing
  single=carry((0,1,0,1,0))
 yaw=rot('Z',turn);D={}
 def put(n,q):
  p=B[n];r=p.bone.matrix_local.to_quaternion()
  l=r.inverted() @ (D.get(p.parent.name,Q()).inverted() if p.parent else Q()) @ q @ r
  if n in last and l.dot(last[n])<0:l.negate()
  last[n]=l.copy();p.rotation_quaternion=l;p.keyframe_insert('rotation_quaternion');D[n]=q
 put('Root',yaw);put('Hips',yaw)
 twist=lead+[-.78,0,-.14,.17,0,.14,-.81,-.06,.14,.12,.12][clip]*air
 lean=[-.1,-.1,.48,-.11,0,-.06,-.11,0,.04,.01,-.05][clip]*air+.09*dip
 tilt=[-.06,0,-.09,.25,0,-.12,0,.04,0,-.31,.06][clip]*air
 if sequence:
  twist+=carry((0,.22,-.26,-.37,0))
  tilt+=carry((0,-.11,.055,-.12,0))
  lean+=carry((0,.045,0,.16,0))
 bow=phrase(.57,.75,.79,1) if salute else 0
 lean+=.31*bow
 tilt-=.24*bow
 def spine(t):return yaw@rot('Z',twist*t)@rot('X',lean*t)@rot('Y',tilt*t)
 for n,t in [('Spine',.34),('Spine1',.7),('Chest',1)]:put(n,spine(t))
 chest=spine(1)
 put('Neck',chest@rot('Z',spot*.38))
 # Look straight into the camera mid-split. A delayed head tilt punctuates
 # the swan tuck while the torso stays stiff.
 glance=[-.61,0,-.51,.46,0,.11,-.64,-.11,.37,-.32,.34][clip]*air
 cock=phrase(.35,.48,.68,.91)*(.42 if clip==8 else -.28 if clip==3 else 0)
 if sequence:
  glance+=carry((0,.57,-.29,-.63,0))
  cock+=carry((0,.10,0,-.21,0))
 put('Head',chest@rot('Z',spot+glance)@rot('Y',cock)@rot('X',-.08-.56*lean-.09*air))
 for i,k in [(1,'.L'),(-1,'.R')]:
  put('Shoulder'+k,chest)
  # Curved port de bras. The wrist follows the elbow, then softens.
  second=((i,-.12,-.07),(.9*i,-.46,-.25),(.92*i,-.31,-.24))
  high=((i*.41,-.26,.88),(-i*.57,-.07,.85),(-i*.95,.03,.34))
  first=((i*.61,-.8,-.35),(-i*.71,-.71,.25),(-i*.99,-.1,.16))
  reach=((.15*i,-1,.25),(.08*i,-1,.15),(-.06*i,-1,.09))
  back=((i*.8,.6,.02),(i*.73,.59,-.15),(i*.73,.47,-.25))
  # High elbows and limp wrists make an intentionally solemn little swan.
  wing=((i,-.15,.56),(.71*i,-.41,-.66),(.08*i,-.17,-1))
  waist=((i*.53,-.05,-.86),(-i*.56,-.46,-.65),(-i*.64,-.08,-.7))
  diagonal=((i*.62,-.18,.92),(i*.51,-.12,.94),(i*.42,-.13,.97))
  target=[back if i<0 else reach,high,reach if i>0 else back,
          high if i>0 else waist,first,high if i<0 else second,high,wing,
          wing,diagonal if i<0 else second,high][clip]
  if reverse and i<0:target=first
  if double:target=high
  if sequence:
   if step==0:target=high if i>0 else second
   if step==1:target=high if i<0 else first
   contacts=(None,second if i>0 else diagonal,first,
             second if i<0 else high,None)
  # A tiny bow with one hand over the heart, then fling the other arm up.
  if salute:
   flourish=diagonal if i<0 else ((.56,-.41,-.8),(-.84,-.19,.52),(-.89,.15,.34))
   target=[V(v).lerp(V(w),bow) for v,w in zip(high,flourish)]
  for j,n in enumerate(['UpperArm','Forearm','Hand']):
   base=V([(i*.82,-.36,-.64),(i*.38,-.81,-.58),(-i*.29,-.83,-.39)][j])
   if sequence:
    # Continue the previous arm line through the landing, with a soft
    # elbow and wrist lag. No return to bras bas between the four steps.
    before,after=contacts[step:step+2]
    if before:base=base.lerp(V(before[j]),1-ramp(.14,.51))
    if after:base=base.lerp(V(after[j]),ramp(.65,1))
    base=base.lerp(V(first[j]),dip*.13)
   else:base=base.lerp(V(first[j]),dip*.49)
   # Raise high arms through second position, clear of the face.
   if target==high:base=base.lerp(V(second[j]),sin(pi*arms)*(.5 if sequence else 1))
   v=base.normalized().lerp(V(target[j]).normalized(),arms)
   flap=.32*sin((u-.34)*pi*5)*arms if target==wing else 0
   put(n+k,chest@rot('Y',i*flap)@aim(n+k,v))
  # Absolute leg angles in a turned-out sagittal plane. Knee and toe
  # share the same heading. Point the toe as the leg lengthens.
  bend=.11+(.31 if clip==7 else .66 if clip in (0,8) else .49)*dip
  out=.67*i
  thigh,shin,point=-bend,bend,0
  if sequence and i==1:
   thigh+=(-.87-thigh)*single;shin+=(.72-shin)*single
   point=1.39*single;out+=(1.20-out)*single
  if clip!=5:
   if sequence and step==1 and i==1:pose=(-1.43,1.09,1.34,1.31)
   elif clip in (0,6):pose=(-1.59,-1.56,-.34,.09) if i==1 else (1.47,1.51,2.63,-.1)
   elif clip==8:pose=(-1.52,1.16,1.57,1.34*i)
   elif clip==9 and i==1:pose=(-1.97,-1.91,-.76,1.42)
   elif clip==2:pose=(-.06,-.035,1.09,.20) if i==1 else (1.08,1.14,2.09,-.15)
   elif (clip in (3,4) or reverse) and i==1:pose=(-1.29,.93,1.21,1.22)
   elif clip==4:pose=(0,0,.83,-.33)
   elif clip==7:pose=(-.03,.015,.79,i*.61)
   else:pose=(0,.025,1.13,i*.39)
   thigh+=(pose[0]-thigh)*air;shin+=(pose[1]-shin)*air
   point=pose[2]*air;out+=(pose[3]-out)*air
  if clip==6:
   # Keep the legs extended and toes pointed during the turn.
   point+=1.08*phrase(.2,.36,.54,.72)
  heading=yaw@rot('Z',out)
  # Close the heels on the straight jumps.
  if clip in (1,7,10) and not reverse and not sequence:heading=heading@rot('Y',i*.09*air)
  for n,theta in [('Thigh',thigh),('Shin',shin)]:
   put(n+k,heading@rot('X',theta)@aim(n+k,(0,0,-1)))
  foot=heading@rot('X',point)
  put('Foot'+k,foot);put('Toe'+k,foot)
 # Ground the supporting foot through plié and pivot on the ball of
 # the right foot in relevé. No vertical root correction in free flight.
 root=B['Root'];root.location=(0,0,0);b.context.view_layer.update()
 ankle=B['Foot.R'].head.copy()
 delta=V((0,0,.101-ankle.z))
 if clip==4:
  ball=B['Toe.R'].head.copy()
  support=ball+(ball-ankle)*.39
  delta=delta.lerp(V((0,0,.02))-support,air)
 elif clip!=5:
  delta*=1-air
  if sequence:
   # Put the right ankle under the centre of mass at single-foot contacts.
   delta.x-=ankle.x*single*(1-air)
   delta.y-=ankle.y*single*(1-air)
 root.location=root.bone.matrix_local.to_quaternion().inverted()@delta
 root.keyframe_insert('location')
a.animation_data.action.name='Ballet'
s.frame_set(1)
b.ops.wm.save_as_mainfile(filepath=os.path.abspath('Drop.blend'),compress=True)
b.ops.export_scene.gltf(filepath=os.path.abspath('../assets/drop.glb'),export_animation_mode='ACTIVE_ACTIONS',export_force_sampling=True,export_frame_range=True)
