type QuantityStepperProps = {
  value: number;
  max: number | null;
  label: string;
  onChange: (value: number) => void;
};

const CEILING = 99;

export const QuantityStepper = ({
  value,
  max,
  label,
  onChange,
}: QuantityStepperProps) => {
  const ceiling = max ?? CEILING;
  const handleDecrease = () => {
    onChange(Math.max(1, value - 1));
  };
  const handleIncrease = () => {
    onChange(Math.min(ceiling, value + 1));
  };

  return (
    <div
      className="inline-flex items-center gap-2"
      role="group"
      aria-label={`Quantity for ${label}`}
    >
      <button
        type="button"
        aria-label={`Decrease quantity for ${label}`}
        disabled={value <= 1}
        onClick={handleDecrease}
        className="inline-flex size-8 cursor-pointer items-center justify-center border border-(--black-color) disabled:cursor-not-allowed disabled:opacity-40"
      >
        −
      </button>
      <span className="min-w-6 text-center tabular-nums" aria-live="polite">
        {value}
      </span>
      <button
        type="button"
        aria-label={`Increase quantity for ${label}`}
        disabled={value >= ceiling}
        onClick={handleIncrease}
        className="inline-flex size-8 cursor-pointer items-center justify-center border border-(--black-color) disabled:cursor-not-allowed disabled:opacity-40"
      >
        +
      </button>
    </div>
  );
};
