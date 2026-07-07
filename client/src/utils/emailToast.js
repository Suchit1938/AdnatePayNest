export const showEmailDeliveryToast = (toast, email, fallbackMessage = "Email notification processed.") => {
  if (!email) return;

  if (email.sent) {
    toast.info(fallbackMessage, { title: "Email notification" });
    return;
  }

  toast.warning(email.message || "Email notification could not be sent.", {
    title: "Email notification",
  });
};
