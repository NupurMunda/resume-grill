/** "Aria", the interviewer's face, shared by the upload, start, call and report screens. */
export function Avatar({ small = false }: { small?: boolean }) {
  return (
    <div className={small ? "avatar small" : "avatar"} aria-hidden="true">
      <span className="ring outer" />
      <span className="ring inner" />
      <span className="face">A</span>
    </div>
  );
}

export function Identity() {
  return (
    <div className="identity">
      <p className="name">Aria</p>
      <p className="role">AI interviewer</p>
    </div>
  );
}
