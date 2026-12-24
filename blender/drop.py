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
# The chin sits below the head pivot. A height-only falloff leaves the
# beard on the neck while the glasses turn with the skull. Follow the
# underside of the jaw back to the ears in bind space (forward is -Y).
body=s.objects['Sifeng']
head=body.vertex_groups['Head']
for v in body.data.vertices:
 x,y,z=v.co
 if z<1.535:continue
 jaw=ease((-y+.22*abs(x)-.064)/.042)
 skull=ease((z-1.552)/.059)
 chin=ease((z-1.535)/.007)*jaw
 # Keep the lateral collar out of the chin mask. Blend the jaw sides
 # only above the shirt, where they meet the cheeks.
 cheek=ease((z-1.547)/.032)*ease((-y+.46*abs(x)-.041)/.045)
 rigid=max(skull,chin,cheek)
 if rigid<=0:continue
 # Preserve the source chest/neck ratio under the jaw. Equal positions
 # use the same mask across UV seams and the separate beard surface.
 if rigid>=1:
  for g in list(group.group for group in v.groups):
   body.vertex_groups[g].remove([v.index])
 else:
  for g in v.groups:g.weight*=1-rigid
 head.add([v.index],rigid,'ADD')
def rot(axis,x):return Q({'X':(1,0,0),'Y':(0,1,0),'Z':(0,0,1)}[axis],x)
def aim(n,v):
 p=B[n].bone
 return (p.tail_local-p.head_local).rotation_difference(V(v))
# Author the line of each arm, then solve rotations down the chain.
# Inheriting the preceding bone's roll avoids the 180-degree ambiguity of
# aiming the palm directly from its bind direction during overhead poses.
def arm_pose(side,line):
 chain=[]
 parent=Q()
 for part,direction,limit in zip(('UpperArm','Forearm','Hand'),line,(pi,2.14,.55)):
  name=part+side
  bone=B[name].bone
  rest=(bone.tail_local-bone.head_local).normalized()
  swing=rest.rotation_difference(parent.inverted()@V(direction).normalized())
  if swing.angle>limit:swing=Q(swing.axis,limit)
  chain.append(swing)
  parent=parent@swing
 return chain
def blend(a,c,t):
 return [r.slerp(q,t) for r,q in zip(a,c)]
# Use the actual outsole in bind space, not the extended toe bone.
ankle_bind=B['Foot.R'].bone.head_local
sole=[v.co-ankle_bind for v in s.objects['Sifeng'].data.vertices if v.co.x<0 and v.co.z<.115]
tip=min(sole,key=lambda v:(rot('X',.83)@v).z)
# The last four seconds form a single phrase. Its three internal contacts
# share poses across beats. The game supplies the ballistic travel.
names=['Grand jete','Tour en l air','Arabesque','Attitude','Pirouette','Port de bras','Finale','Petit saute','Swan tuck','Developpe','Soubresaut',
       'Reverse passe','Double pirouette','Curtain call',
       'Croise','Tour passe','Grand jete en avant','Swan recovery','Listen left','Listen right']
s.frame_end=1+60*len(names)
last={}
for f in range(s.frame_end):
 s.frame_set(f+1)
 section=min(len(names)-1,f//60);u=(f-60*section)/60
 # Bonus phrases share their takeoff and landing with the base jump.
 sequence=14<=section<18
 listen=section in (18,19)
 side=1 if section==18 else -1
 step=section-14
 clip={11:1,12:4,13:6,14:2,15:1,16:0,17:8,18:7,19:7}.get(section,section)
 reverse=section==11
 double=section==12
 salute=section==13
 if f%60==0 and f+1<s.frame_end:s.timeline_markers.new(names[section],frame=f+1)
 def ramp(x,y):return ease((u-x)/(y-x))
 def phrase(a,c,d,e):return ramp(a,c)*(1-ramp(d,e))
 dip=phrase(0,.122,.126,.269)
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
  spot=-.61*sin(spin)-.55*lead
 elif clip==4:
  air=phrase(.1,.31,.78,.98)
  arms=phrase(.06,.3,.77,1)
  # Delay the head on departure and let it lead on each return to front.
  # A nearly constant spin between short ramps keeps the double turn readable.
  t=min(1,max(0,(u-.13)/.76))
  edge=.16
  progress=(t*t/(2*edge) if t<edge else
            1-edge-(1-t)**2/(2*edge) if t>1-edge else t-edge/2)
  turn=(4 if double else 2)*pi*progress/(1-edge)
  spot=-.60*sin(turn)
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
   spot=-.61*sin(2*pi*ramp(.22,.965))-.55*lead
  # Separate the hand-off at each contact from the airborne silhouette.
  incoming=1-ramp(.16,.51)
  outgoing=ramp(.67,1)
  def carry(values):return values[step]*incoming+values[step+1]*outgoing
  single=carry((0,1,0,1,0))
 # Two petits sautes in one beat. The arm line stays continuous through
 # the middle contact. Only the legs repeat the half-beat plie.
 if listen:
  hop=(2*u)%1
  dip=ease(hop/.14)*(1-ease((hop-.14)/.15))
  air=ease((hop-.22)/.29)*(1-ease((hop-.67)/.31))
  listen_in=phrase(.015,.33,.41,.74)
  fan=phrase(.40,.71,.78,1)
  turn=side*(-.24*listen_in+.39*fan)
  lead=side*(-.17*listen_in+.22*fan)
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
 if listen:
  tilt=side*(.18*listen_in-.15*fan)
  lean=.12*listen_in-.13*fan+.045*dip
 bow=phrase(.57,.75,.79,1) if salute else 0
 lean+=.31*bow
 tilt-=.24*bow
 def spine(t):return yaw@rot('Z',twist*t)@rot('X',lean*t)@rot('Y',tilt*t)
 for n,t in [('Spine',.34),('Spine1',.7),('Chest',1)]:put(n,spine(t))
 chest=spine(1)
 # Nod through the landing, glance along the route before opening the
 # arms, then lift the chin. All offsets return to zero at clip joins.
 look=phrase(.04,.21,.26,.47)
 nod=.23*phrase(.005,.135,.15,.34)-.13*phrase(.26,.48,.60,.82)
 if clip==5:nod=.14*sin(4*pi*u)*air
 if clip==4:nod=.18*dip-.11*air+.07*sin(2*turn)
 glance_ahead=.32*look if clip!=4 else .13*look
 put('Neck',chest@rot('Z',spot*.38+glance_ahead*.35)@rot('X',nod*.4))
 # Look straight into the camera mid-split. A delayed head tilt punctuates
 # the swan tuck while the torso stays stiff.
 glance=[-.61,0,-.51,.46,0,.11,-.64,-.11,.37,-.32,.34][clip]*air
 cock=phrase(.35,.48,.68,.91)*(.42 if clip==8 else -.28 if clip==3 else 0)
 if sequence:
  glance+=carry((0,.57,-.29,-.63,0))
  cock+=carry((0,.10,0,-.21,0))
 if listen:
  glance=side*(-.21*listen_in-.35*fan)
  cock=side*(.19*listen_in-.09*fan)
 put('Head',chest@rot('Z',spot+glance+glance_ahead)@rot('Y',cock-.14*look+.09*air)@rot('X',nod-.08-.56*lean-.09*air))
 for i,k in [(1,'.L'),(-1,'.R')]:
  # Curved port de bras. The wrist follows the elbow, then softens.
  second=((i,-.12,-.07),(.9*i,-.46,-.25),(.92*i,-.31,-.24))
  high=((i*.45,-.27,.87),(-i*.76,-.08,.68),(-i*.98,.01,.20))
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
  low=((i*.82,-.36,-.64),(i*.38,-.81,-.58),(-i*.29,-.83,-.39))
  base=arm_pose(k,low)
  if sequence:
   before,after=contacts[step:step+2]
   if before:base=blend(base,arm_pose(k,before),1-ramp(.14,.51))
   if after:base=blend(base,arm_pose(k,after),ramp(.65,1))
  base=blend(base,arm_pose(k,first),dip*(.09 if sequence else .24))
  if target==high:
   base=blend(base,arm_pose(k,second),sin(pi*arms)*(.29 if sequence else .54))
  goal=arm_pose(k,target)
  if salute:
   flourish=diagonal if i<0 else ((.56,-.41,-.8),(-.84,-.19,.52),(-.89,.15,.34))
   goal=blend(goal,arm_pose(k,flourish),phrase(.49,.75,.79,1))
  # Keep the elbow soft and let the wrist trail the opening slightly.
  upper,elbow,palm=[r.slerp(q,arms-lag*sin(arms*pi)) for r,q,lag in zip(base,goal,(0,.03,.06))]
  flap=.26*sin((u-.34)*pi*5)*arms if target==wing else 0
  if listen:
   # The listening palm turns inward, its opposite arm counterbalances.
   # Fan out from shoulder to elbow to wrist as the dancer springs up.
   cup=((i*.78,.025,.12),(-i*.66,-.04,.80),(-i*.70,.16,.61))
   gather=arm_pose(k,cup if i==side else back)
   open_line=arm_pose(k,diagonal if i==side else second)
   def sweep(j):
    delay=(0,.036,.068)[j]
    rise=ease((u-.01-delay)/.32)
    unfurl=ease((u-.38-delay)/.30)
    close=ease((u-.73-delay*.35)/(.27-delay*.35))
    return base[j].slerp(gather[j],rise).slerp(open_line[j],unfurl).slerp(base[j],close)
   upper,elbow,palm=[sweep(j) for j in range(3)]
   flap=0
  # A small wrist extension follows the elbow on an open reach. Keep
  # fifth position, pirouettes and resting contact frames unchanged.
  if target in (back,reach,second,diagonal) and not listen:
   palm=rot('Y',i*.17*(phrase(.17,.36,.38,.61)-phrase(.55,.7,.74,.94)))@palm
  upper=rot('Y',i*flap)@upper
  humerus=upper@(B['UpperArm'+k].bone.tail_local-B['UpperArm'+k].bone.head_local).normalized()
  lift=ease((humerus.z+.49)/1.35)
  put('Shoulder'+k,chest@rot('Y',-i*.22*lift))
  put('UpperArm'+k,chest@upper)
  put('Forearm'+k,chest@upper@elbow)
  put('Hand'+k,chest@upper@elbow@palm)
  # Absolute leg angles in a turned-out sagittal plane. Knee and toe
  # share the same heading. Point the toe as the leg lengthens.
  bend=.11+(.24 if clip==7 else .46 if clip in (0,8) else .39)*dip
  out=.67*i
  thigh,shin,point=-bend,bend,0
  if sequence and i==1:
   thigh+=(-1.07-.13*dip-thigh)*single;shin+=(1.12+.13*dip-shin)*single
   point=1.52*single;out+=(1.20-out)*single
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
   point+=(pose[2]-point)*air;out+=(pose[3]-out)*air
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
  foot=D['Foot.R']
  contact=ankle+foot@tip
  delta.x=-contact.x*air
  delta.y=-contact.y*air
  delta.z=-ankle.z-min((foot@v).z for v in sole)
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
b.ops.export_scene.gltf(filepath=os.path.abspath('../assets/drop.glb'),export_animation_mode='ACTIVE_ACTIONS',export_force_sampling=True,export_frame_range=True,export_anim_slide_to_zero=True)
