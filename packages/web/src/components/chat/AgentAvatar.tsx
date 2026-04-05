interface Props {
  name: string;
  size?: number;
}

function hashCode(str: string): number {
  let hash = 0;
  for (let i = 0; i < str.length; i++) {
    hash = (hash << 5) - hash + str.charCodeAt(i);
    hash |= 0;
  }
  return Math.abs(hash);
}

const AVATAR_COLORS = [
  "#E040FB",
  "#00BCD4",
  "#FF5722",
  "#4CAF50",
  "#FF9800",
  "#3F51B5",
  "#009688",
  "#F44336",
  "#2196F3",
  "#8BC34A",
];

export function AgentAvatar({ name, size = 32 }: Props) {
  const color = AVATAR_COLORS[hashCode(name) % AVATAR_COLORS.length];
  const initial = name.slice(0, 1).toUpperCase();
  const fontSize = Math.round(size * 0.4);

  return (
    <div
      style={{
        width: size,
        height: size,
        backgroundColor: color,
        fontSize,
        flexShrink: 0,
      }}
      className="border border-black flex items-center justify-center font-black text-white"
      title={name}
    >
      {initial}
    </div>
  );
}
