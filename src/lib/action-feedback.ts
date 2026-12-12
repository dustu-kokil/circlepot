export type Feedback = {
  tone: "success" | "error";
  title: string;
  detail?: string;
  transactionHash?: string;
};

export type FeedbackAction = (data: FormData) => Promise<Feedback>;
