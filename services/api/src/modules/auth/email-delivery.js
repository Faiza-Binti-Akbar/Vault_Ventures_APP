function createEmailDelivery(transport) {
  return {
    available: Boolean(transport),
    async send(message) {
      if (!transport) throw new Error('Email delivery is disabled');
      await transport.send(message);
    },
  };
}

module.exports = { createEmailDelivery };
