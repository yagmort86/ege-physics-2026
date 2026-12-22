import os
from flask_sqlalchemy import SQLAlchemy
from flask_bcrypt import Bcrypt

db = SQLAlchemy()
bcrypt = Bcrypt()

# Use environment variable for database URL
DATABASE_URL = os.environ.get('DATABASE_URL', 'sqlite:///platform.db')

class User(db.Model):
    __tablename__ = 'users'
    id = db.Column(db.Integer, primary_key=True)
    name = db.Column(db.String(50), nullable=False)
    surname = db.Column(db.String(50), nullable=False)
    password_hash = db.Column(db.String(128), nullable=False)
    role = db.Column(db.String(20), default='student') # student, admin
    is_approved = db.Column(db.Boolean, default=False) 

class Subject(db.Model):
    __tablename__ = 'subjects'
    id = db.Column(db.String(50), primary_key=True)
    title = db.Column(db.String(100), nullable=False)

class Progress(db.Model):
    __tablename__ = 'progress'
    id = db.Column(db.Integer, primary_key=True)
    user_id = db.Column(db.Integer, db.ForeignKey('users.id'), nullable=False)
    subject_id = db.Column(db.String(50), nullable=False) 
    task_id = db.Column(db.String(50), nullable=False)
    answer = db.Column(db.String(255))
    is_correct = db.Column(db.Boolean, default=False)
    timestamp = db.Column(db.DateTime, default=db.func.current_timestamp())

