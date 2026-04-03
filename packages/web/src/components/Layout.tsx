import type { ReactNode } from "react";
import { NavLink } from "react-router";

interface LayoutProps {
  children: ReactNode;
}

const navItems = [
  { to: "/chat", label: "Chat", icon: "\u{1F4AC}" },
  { to: "/workflows", label: "Flows", icon: "\u{1F504}" },
  { to: "/traces", label: "Traces", icon: "\u{1F4CA}" },
  { to: "/proposals", label: "Proposals", icon: "\u{1F4CB}" },
  { to: "/cost", label: "Cost", icon: "\u{1F4B0}" },
  { to: "/settings", label: "Settings", icon: "\u2699\uFE0F" },
];

export function Layout({ children }: LayoutProps) {
  return (
    <div
      style={{
        display: "flex",
        height: "100vh",
        width: "100vw",
        fontFamily:
          '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif',
        color: "#1d1d1f",
        backgroundColor: "#f5f5f7",
      }}
    >
      {/* Sidebar navigation */}
      <nav
        style={{
          width: 60,
          minWidth: 60,
          backgroundColor: "#1a1a2e",
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          paddingTop: 16,
          gap: 4,
        }}
      >
        {/* Logo area */}
        <div
          style={{
            width: 36,
            height: 36,
            borderRadius: 8,
            backgroundColor: "#0066cc",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            color: "#fff",
            fontSize: 16,
            fontWeight: 700,
            marginBottom: 20,
          }}
        >
          N
        </div>

        {navItems.map((item) => (
          <NavLink
            key={item.to}
            to={item.to}
            style={({ isActive }) => ({
              width: 44,
              height: 44,
              borderRadius: 8,
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              justifyContent: "center",
              textDecoration: "none",
              backgroundColor: isActive
                ? "rgba(255, 255, 255, 0.15)"
                : "transparent",
              color: isActive ? "#fff" : "rgba(255, 255, 255, 0.55)",
              fontSize: 9,
              fontWeight: 500,
              gap: 2,
              transition: "background-color 0.15s, color 0.15s",
              cursor: "pointer",
            })}
          >
            <span style={{ fontSize: 18, lineHeight: 1 }}>{item.icon}</span>
            <span>{item.label}</span>
          </NavLink>
        ))}
      </nav>

      {/* Main content area */}
      <div style={{ flex: 1, display: "flex", minWidth: 0 }}>{children}</div>
    </div>
  );
}
