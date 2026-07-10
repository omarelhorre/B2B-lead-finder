export interface TelegramConfig {
  botToken: string;
  chatId: string;
}

/** A generic notification sink: send a short plain-text message somewhere. */
export interface MessageSink {
  send(text: string): Promise<boolean>;
}
