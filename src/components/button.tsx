interface Props {
  isSubmit?: boolean;
  isDanger?: boolean;
  isDisabled?: boolean;
  isFullWidth?: boolean;
  children: React.ReactNode;
  onClick?: () => void;
  ariaLabel?: string;
}

// On reload, Firefox re-enables a button that was enabled before, even if the
// server rendered it as disabled, so it could be used before hydration.
// autocomplete="off" prevents this, but is not part of React's button types.
// See https://bugzilla.mozilla.org/show_bug.cgi?id=654072
const preventStateRestore = { autoComplete: "off" };

export default function Button({
  isSubmit = false,
  isDanger = false,
  isDisabled = false,
  isFullWidth = false,
  onClick,
  ariaLabel,
  children,
}: Props) {
  const colorClasses = isDisabled
    ? "bg-gray-400 text-gray-200 cursor-not-allowed"
    : isDanger
      ? "bg-mkerror hover:bg-mkerror-muted active:bg-mkerror-muted"
      : "bg-mk hover:bg-mk-tertiary active:bg-mk-tertiary text-white";
  const classes = `text-white-100 rounded py-2 px-4 mt-1 mb-1 transition-colors duration-[250ms] ${colorClasses}${isFullWidth ? " w-full" : ""}`;

  return (
    <button
      type={isSubmit ? "submit" : "button"}
      className={classes}
      disabled={isDisabled}
      aria-label={ariaLabel}
      {...preventStateRestore}
      {...(onClick ? { onClick } : {})}
    >
      {children}
    </button>
  );
}
