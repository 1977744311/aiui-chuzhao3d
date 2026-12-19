import { createFlight } from '../aiui/models/flight.js'
import { createFox } from '../models/fox.js'
import { createRover } from '../models/rover.js'
import { createPlanet } from '../models/planet.js'

export const exhibits = [
  {
    id:'plane', title:'云端邮差', english:'Cloud Post', label:'部件装配', yaw:-43, pitch:14,
    create:createFlight, source:'examples/aiui/models/flight.js',
    caption:'拆开机翼和螺旋桨，看看 7 组部件怎样拼成一架飞机。'
  },
  {
    id:'fox', title:'松林小狐', english:'Pine Fox', label:'角色动作', yaw:-23, pitch:7,
    create:createFox, source:'examples/models/fox.js',
    caption:'眨眼来自关键帧。耳朵跟着头摆动，尾巴绕着髋部轻轻摇晃。'
  },
  {
    id:'rover', title:'月面巡游车', english:'Lunar Rover', label:'机械联动', yaw:-36, pitch:14,
    create:createRover, source:'examples/models/rover.js',
    caption:'六个轮子依次起伏。镜头、机械臂和车身都有自己的转轴。'
  },
  {
    id:'planet', title:'星环观测站', english:'Ring Station', label:'曲面遮挡', yaw:-18, pitch:16,
    create:createPlanet, source:'examples/models/planet.js',
    caption:'两道星环穿过行星前后。转到侧面，看哪些部分会被挡住。'
  }
]
export const repository = 'https://github.com/1977744311/aiui-chuzhao3d'
