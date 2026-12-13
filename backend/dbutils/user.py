
# create user
# store user sessions

def create_user(user_data):
    """
    Creates a new user in the database
    
    Input:
        user_data: Dictionary containing user information
    Output: None
    """
    pass


def get_user(user_id):
    """
    Retrieves user information from the database
    
    Input:
        user_id: Unique identifier for the user
    Output:
        user_data: Dictionary containing user information
    """
    pass

def update_user(user_id, user_data):
    """
    Updates user information in the database
    
    Input:
        user_id: Unique identifier for the user
        user_data: Dictionary containing updated user information
    Output: None
    """
    pass

def delete_user(user_id):
    """
    Deletes a user from the database
    
    Input:
        user_id: Unique identifier for the user
    Output: None
    """
    pass

def store_user_session(user_id, session_data):
    """
    Stores user session information in the database
    
    Input:
        user_id: Unique identifier for the user
        session_data: Dictionary containing session information
    Output: None
    """
    pass


def make_session_inactive(session_id):
    """
    Marks a user session as inactive in the database
    
    Input:
        session_id: Unique identifier for the session
    Output: None
    """
    pass


def is_user_active(user_id):
    """
    Checks if a user is active in session table
    
    Input:
        user_id: Unique identifier for the user 
    Output:
        Boolean indicating if the user is active
    """
    pass