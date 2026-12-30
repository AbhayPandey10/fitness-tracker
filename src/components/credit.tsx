/** Required wherever the anatomy figures appear. */
export function AnatomyCredit({ className = "" }: { className?: string }) {
  return (
    <p className={`text-xs leading-normal text-mute ${className}`}>
      Muscle anatomy adapted from BodyParts3D, © The Database Center for Life Science licensed under CC Attribution 4.0 International
    </p>
  );
}
