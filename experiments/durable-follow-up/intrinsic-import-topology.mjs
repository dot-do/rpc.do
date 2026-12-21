// Validate the closed static/evaluation seam without assuming names or
// source order. Two independent static dependencies wait for the same
// deferred target; the entry requests the settled result after both.
export function validIntrinsicImportJoin(entry,target,owners,awaitOwners,reaches){
  if(typeof target!=='string'||owners.size!==3||!owners.has(entry)||
      awaitOwners.size!==1||!awaitOwners.has(target)||reaches(entry,target))return false
  const [left,right]=[...owners].filter(owner=>owner!==entry)
  return reaches(entry,left)&&reaches(entry,right)&&!reaches(left,right)&&!reaches(right,left)
}
