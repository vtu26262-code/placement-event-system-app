const { askCampusAssistant } = require('../services/claudeService');

exports.chat = async (req, res, next) => {
  try {
    const { message, history = [] } = req.body;
    if (!message || !String(message).trim()) {
      return res.status(400).json({ success: false, message: 'Message cannot be empty.' });
    }

    const result = await askCampusAssistant({
      user: req.user,
      message: String(message).trim(),
      history,
    });

    res.json({
      success: true,
      reply: result.reply,
      mode: result.mode,
    });
  } catch (err) {
    next(err);
  }
};
