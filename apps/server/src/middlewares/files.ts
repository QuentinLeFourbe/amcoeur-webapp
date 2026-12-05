import multer from "multer";

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 50 * 1024 * 1024, // 50Mo max
    fieldSize: 50 * 1024 * 1024, // 50Mo
  },
});

export default upload;
