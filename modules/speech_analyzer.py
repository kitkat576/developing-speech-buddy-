import os
import whisper


class AudioProcessor:
    """Аудио файлдарды қабылдау және алдын ала өңдеу класы"""

    def __init__(self, file_path: str):
        self.file_path = file_path

    def validate_audio(self) -> bool:
        # Файлдың бар-жоғын тексеру
        return os.path.exists(self.file_path)


class SpeechAnalyzer(AudioProcessor):
    """Сөйлеуді талдау және автоматты бағалау класы (Whisper негізінде)"""

    def __init__(self, file_path: str):
        super().__init__(file_path)
        # Whisper моделін жүктейміз (бастапқыда 'tiny' немесе 'base' нұсқасы жылдам жұмыс істейді)
        self.model = whisper.load_model("base")

    def transcribe_audio(self) -> str:
        """Аудионы мәтінге айналдыру"""
        if not self.validate_audio():
            return "Қате: Аудио файл табылмады!"

        # Whisper арқылы дыбысты тану (тілді автоматты анықтайды немесе 'kk' / 'ru' деп көрсетуге болады)
        result = self.model.transcribe(self.file_path, language="kk")
        return result.get("text", "").strip()

    def evaluate_pronunciation(self, target_word: str, recognized_text: str) -> dict:
        """Баланың айтқан сөзін берілген тапсырмамен салыстырып бағалау"""
        target_clean = target_word.lower().strip()
        recognized_clean = recognized_text.lower().strip()

        # Қарапайым салыстыру логикасы (кейін мұны дәлірек етуге болады)
        if target_clean in recognized_clean or recognized_clean in target_clean:
            score = 100.0
            feedback = "Өте жақсы! Сөз анық және дұрыс айтылды."
        else:
            score = 50.0
            feedback = f"Талпыныс жақсы, бірақ '{target_word}' сөзінің орнына '{recognized_text}' болып естілді. Қайталап көріңіз."

        return {
            "target_word": target_word,
            "recognized_text": recognized_text,
            "accuracy_score": score,
            "feedback": feedback
        }