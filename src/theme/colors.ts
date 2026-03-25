export interface AppPalette {
  background: string;
  surface: string;
  surfaceElevated: string;
  border: string;
  textPrimary: string;
  textSecondary: string;
  textMuted: string;
  accent: string;
  accentMuted: string;
  danger: string;
}

export const colors: { light: AppPalette; dark: AppPalette } = {
  light: {
    background: "#F5F7FB",
    surface: "#FFFFFF",
    surfaceElevated: "#F9FAFC",
    border: "#DCE3EE",
    textPrimary: "#0E1320",
    textSecondary: "#3D4A5F",
    textMuted: "#68758A",
    accent: "#2D72FF",
    accentMuted: "#EAF1FF",
    danger: "#C62828",
  },
  dark: {
    background: "#0C0F15",
    surface: "#141A24",
    surfaceElevated: "#1A2330",
    border: "#2B3444",
    textPrimary: "#F2F5FA",
    textSecondary: "#BCC6D8",
    textMuted: "#8E9BB2",
    accent: "#6B9BFF",
    accentMuted: "#162239",
    danger: "#FF7B7B",
  },
};
