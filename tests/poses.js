export const poses = [
  [0, -43, 14, 0, false, 'gloss'],
  [.34, 0, 0, 0, true, 'gloss'],
  [.87, 38, 23, 1, false, 'flat'],
  [1.21, 84, -16, 0, true, 'flat'],
  [1.84, 167, 8, 1, true, 'gloss'],
  [2.23, -126, 42, 0, false, 'gloss'],
  [2.53, -16, 12, 1, true, 'flat'],
  [3.77, -67, 29, 0, false, 'flat']
].map(([time,yaw,pitch,spread,mono,quality]) => ({time,yaw,pitch,spread,mono,quality,zoom:1.12}))

export const modes = [
  { backend: 'wasm', buffered: false },
  { backend: 'js', buffered: false },
  { backend: 'js', buffered: true },
  { backend: 'wasm', buffered: true }
]
