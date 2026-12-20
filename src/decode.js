export function decode(s,out){
  if(typeof s!=='string'||s.length!==Math.ceil(out.length*4/3))throw new Error('Invalid encoded length')
  let word=0,bits=0,cursor=0
  for(let i=0;i<s.length;i++){
    const c=s.charCodeAt(i)
    const digit=c>=97&&c<=122?c-71:c>=65&&c<=90?c-65:c>=48&&c<=57?c+4:c===43?62:c===47?63:-1
    if(digit<0)throw new Error('Invalid encoded data')
    word=(word<<6)|digit
    bits+=6
    if(bits>=8){bits-=8;out[cursor++]=word>>>bits}
  }
  return out
}
