import { useCallback, useMemo, type ReactNode } from "react";
import { Alert, type AlertButton } from "react-native";

export interface AppDialogConfirmOptions {
  title: string;
  message: string;
  confirmLabel: string;
  cancelLabel?: string;
  destructive?: boolean;
  onConfirm?: () => void;
  onCancel?: () => void;
}

export interface DialogAction {
  label: string;
  variant?: "default" | "cancel" | "secondary" | "destructive";
  onPress?: () => void;
}

export interface AppDialogOptions {
  title: string;
  message: string;
  actions: DialogAction[];
}

export interface AppDialogApi {
  showConfirm: (options: AppDialogConfirmOptions) => void;
  showDialog: (options: AppDialogOptions) => void;
  dialogNode: ReactNode;
}

export function useAppDialog(): AppDialogApi {
  const showConfirm = useCallback((options: AppDialogConfirmOptions) => {
    const actions: AlertButton[] = [];

    if (options.cancelLabel) {
      actions.push({
        text: options.cancelLabel,
        style: "cancel",
        onPress: options.onCancel,
      });
    }

    actions.push({
      text: options.confirmLabel,
      style: options.destructive ? "destructive" : "default",
      onPress: options.onConfirm,
    });

    Alert.alert(options.title, options.message, actions);
  }, []);

  const showDialog = useCallback((options: AppDialogOptions) => {
    const actions: AlertButton[] = options.actions.map((action) => ({
      text: action.label,
      style:
        action.variant === "cancel"
          ? "cancel"
          : action.variant === "destructive"
            ? "destructive"
            : "default",
      onPress: action.onPress,
    }));

    Alert.alert(options.title, options.message, actions);
  }, []);

  return useMemo(
    () => ({
      showConfirm,
      showDialog,
      dialogNode: null,
    }),
    [showConfirm, showDialog]
  );
}
